import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Mail } from "lucide-react";
import { Sidebar } from "@/components/ui/Sidebar";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { SectionCard } from "@/components/dashboard/SectionCard";
import type {
  EngagedLabour,
  EngagedMother,
  LabourActivityPage,
} from "@/components/labour/LabourTypes";
import type { CloudflareAccessIdentity } from "@/hooks/useCloudflareAccess";

interface MotherEmailsProps {
  user: CloudflareAccessIdentity | null;
  onLogout: () => void;
}

type ScanState = "idle" | "scanning" | "done" | "error";

// Each page fans out to one Durable Object per labour, so keep pages modest.
const PAGE_SIZE = 50;

const buttonClass =
  "font-mono font-bold uppercase text-sm px-6 py-2 border-2 border-cp-black bg-cp-orange text-cp-paper shadow-hard hover:bg-[#ff7722] transition-all hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none active:translate-x-1 active:translate-y-1 active:shadow-none disabled:opacity-50 disabled:cursor-not-allowed";

function groupByMother(labours: EngagedLabour[]): EngagedMother[] {
  const mothers = new Map<string, EngagedMother>();
  for (const labour of labours) {
    const existing = mothers.get(labour.mother_id);
    if (existing) {
      existing.labour_count += 1;
      existing.contraction_count += labour.contraction_count;
      existing.labour_update_count += labour.labour_update_count;
      existing.mother_email ??= labour.mother_email;
    } else {
      mothers.set(labour.mother_id, {
        mother_id: labour.mother_id,
        mother_name: labour.mother_name,
        mother_email: labour.mother_email,
        labour_count: 1,
        contraction_count: labour.contraction_count,
        labour_update_count: labour.labour_update_count,
      });
    }
  }
  return [...mothers.values()].sort((a, b) =>
    (a.mother_email ?? "~").localeCompare(b.mother_email ?? "~"),
  );
}

function csvField(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(mothers: EngagedMother[]) {
  const header = [
    "email",
    "name",
    "mother_id",
    "labours",
    "contractions",
    "updates",
  ];
  const rows = mothers.map((m) =>
    [
      m.mother_email,
      m.mother_name,
      m.mother_id,
      m.labour_count,
      m.contraction_count,
      m.labour_update_count,
    ]
      .map(csvField)
      .join(","),
  );
  const blob = new Blob([[header.join(","), ...rows].join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `engaged-mothers-${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border-2 border-cp-black bg-cp-paper p-4 shadow-hard">
      <p className="text-xs text-cp-gray uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-bold text-cp-black dark:text-cp-charcoal">
        {value}
      </p>
    </div>
  );
}

const MotherEmails = ({ user, onLogout }: MotherEmailsProps) => {
  const [state, setState] = useState<ScanState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [scanned, setScanned] = useState(0);
  const [labours, setLabours] = useState<EngagedLabour[]>([]);
  const [failedLabourIds, setFailedLabourIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const mothers = useMemo(() => groupByMother(labours), [labours]);
  const emails = useMemo(
    () =>
      mothers
        .map((m) => m.mother_email)
        .filter((email): email is string => !!email),
    [mothers],
  );
  const mothersWithoutEmail = mothers.length - emails.length;

  const runScan = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setState("scanning");
    setError(null);
    setScanned(0);
    setLabours([]);
    setFailedLabourIds([]);
    setCopied(false);

    let cursor: string | null = null;
    try {
      do {
        const url = new URL(
          "/api/v1/admin/labours/activity",
          window.location.origin,
        );
        url.searchParams.set("limit", String(PAGE_SIZE));
        if (cursor) url.searchParams.set("cursor", cursor);

        const response = await fetch(url.toString(), {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(
            `Scan failed (${response.status}): ${await response.text()}`,
          );
        }

        const page: LabourActivityPage = await response.json();
        setScanned((prev) => prev + page.scanned);
        setLabours((prev) => [...prev, ...page.data]);
        setFailedLabourIds((prev) => [...prev, ...page.failed_labour_ids]);
        cursor = page.has_more ? page.next_cursor : null;
      } while (cursor);

      setState("done");
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error("Error scanning labours:", err);
      setError(err instanceof Error ? err.message : String(err));
      setState("error");
    }
  };

  const copyEmails = async () => {
    await navigator.clipboard.writeText(emails.join(", "));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hasResults = state !== "idle";

  return (
    <div className="min-h-screen bg-cp-beige scanlines flex max-w-full">
      <Sidebar user={user} onLogout={onLogout} />
      <main className="flex-1 min-w-0 px-4 py-8 sm:px-6 lg:px-8 max-w-full">
        <div className="max-w-7xl mx-auto w-full space-y-6 font-mono">
          <PageHeader
            title="MOTHER_EMAILS"
            subtitle=":: MOTHERS_WITH_CONTRACTIONS_OR_UPDATES ::"
            icon={<Mail className="size-8 text-cp-orange" />}
          />

          <SectionCard title="SCAN">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="text-sm text-cp-charcoal space-y-1">
                <p>
                  &gt; Finds mothers with at least one labour that has a
                  contraction or an update.
                </p>
                <p className="text-cp-gray">
                  &gt; Only updates the mother wrote count; automatic updates
                  are ignored. Deleted labours are skipped.
                </p>
              </div>
              <Button
                onClick={runScan}
                disabled={state === "scanning"}
                className={buttonClass}
              >
                [
                {state === "scanning"
                  ? `SCANNING... ${scanned}`
                  : hasResults
                    ? "RESCAN"
                    : "RUN_SCAN"}
                ]
              </Button>
            </div>
          </SectionCard>

          {error && (
            <div className="border-2 border-cp-black bg-cp-paper p-6 shadow-hard">
              <p className="text-sm text-cp-charcoal">
                <strong>[ERROR]</strong> {error}
              </p>
              <p className="text-xs text-cp-gray mt-2">
                &gt; Results below are partial. Run the scan again.
              </p>
            </div>
          )}

          {hasResults && (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Stat label="LABOURS_SCANNED" value={scanned} />
                <Stat label="ENGAGED_LABOURS" value={labours.length} />
                <Stat label="MOTHERS" value={mothers.length} />
                <Stat label="EMAILS" value={emails.length} />
              </div>

              {(failedLabourIds.length > 0 || mothersWithoutEmail > 0) && (
                <div className="border-2 border-cp-orange bg-cp-paper p-4 shadow-hard text-sm text-cp-charcoal space-y-2">
                  <p className="flex items-center gap-2 font-bold text-cp-orange">
                    <AlertTriangle className="size-4" /> WARNINGS
                  </p>
                  {mothersWithoutEmail > 0 && (
                    <p>
                      &gt; {mothersWithoutEmail} mother(s) have no email address
                      (account deleted or no primary email).
                    </p>
                  )}
                  {failedLabourIds.length > 0 && (
                    <>
                      <p>
                        &gt; {failedLabourIds.length} labour(s) could not be
                        checked, so their mothers may be missing:
                      </p>
                      <ul className="text-xs text-cp-gray break-all pl-4">
                        {failedLabourIds.map((id) => (
                          <li key={id}>{id}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              <SectionCard title="MOTHERS">
                <div className="flex flex-wrap gap-3 mb-6">
                  <Button
                    onClick={copyEmails}
                    disabled={state === "scanning" || emails.length === 0}
                    className={buttonClass}
                  >
                    [{copied ? "COPIED" : `COPY_${emails.length}_EMAILS`}]
                  </Button>
                  <Button
                    onClick={() => downloadCsv(mothers)}
                    disabled={state === "scanning" || mothers.length === 0}
                    className={buttonClass}
                  >
                    [DOWNLOAD_CSV]
                  </Button>
                </div>

                {mothers.length === 0 ? (
                  <p className="text-sm text-cp-gray">
                    &gt;{" "}
                    {state === "scanning"
                      ? "Scanning..."
                      : "No mothers matched."}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b-2 border-cp-black text-xs text-cp-gray uppercase tracking-wider">
                          <th className="py-2 pr-4">Email</th>
                          <th className="py-2 pr-4">Name</th>
                          <th className="py-2 pr-4 text-right">Labours</th>
                          <th className="py-2 pr-4 text-right">Contractions</th>
                          <th className="py-2 text-right">Updates</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mothers.map((mother) => (
                          <tr
                            key={mother.mother_id}
                            className="border-b border-cp-black/30 text-cp-charcoal"
                          >
                            <td className="py-2 pr-4 break-all">
                              {mother.mother_email ?? (
                                <span className="text-cp-orange">NO_EMAIL</span>
                              )}
                            </td>
                            <td className="py-2 pr-4">{mother.mother_name}</td>
                            <td className="py-2 pr-4 text-right">
                              {mother.labour_count}
                            </td>
                            <td className="py-2 pr-4 text-right">
                              {mother.contraction_count}
                            </td>
                            <td className="py-2 text-right">
                              {mother.labour_update_count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default MotherEmails;
