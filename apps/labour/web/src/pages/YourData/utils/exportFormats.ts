import type { ContractionReadModel } from '@base/clients/labour_service';
import type { ExportedLabour, ExportedSubscription, UserDataExport } from './collectUserData';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** "BIRTH_PARTNER" -> "Birth partner" */
export function humanise(value: string): string {
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** 45 -> "45s", 125 -> "2m 05s", 7380 -> "2h 03m" */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return '';
  }
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export interface ContractionRow {
  start: string;
  durationSeconds: number;
  /** Seconds from the previous contraction's start to this one's. Null for the first. */
  intervalSeconds: number | null;
  intensity: number | null;
}

/** Expects contractions sorted by start time, as collectUserData returns them. */
export function toContractionRows(contractions: ContractionReadModel[]): ContractionRow[] {
  return contractions.map((contraction, index) => {
    const previous = contractions[index - 1];
    const start = new Date(contraction.duration.start_time).getTime();
    return {
      start: contraction.duration.start_time,
      durationSeconds: contraction.duration_seconds,
      intervalSeconds: previous
        ? (start - new Date(previous.duration.start_time).getTime()) / 1000
        : null,
      intensity: contraction.intensity,
    };
  });
}

function labourTitle({ labour }: ExportedLabour): string {
  return labour.labour_name || `Labour planned ${formatDate(labour.created_at)}`;
}

function detailRow(label: string, value: string): string {
  return value ? `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : '';
}

function renderLabour(entry: ExportedLabour): string {
  const { labour, contractions, updates, subscribers } = entry;

  const details = `
    <table class="details">
      ${detailRow('Due date', formatDate(labour.due_date))}
      ${detailRow('First labour', labour.first_labour ? 'Yes' : 'No')}
      ${detailRow('Phase', humanise(labour.current_phase))}
      ${detailRow('Started', formatDateTime(labour.start_time))}
      ${detailRow('Ended', formatDateTime(labour.end_time))}
      ${detailRow('Notes', labour.notes ?? '')}
    </table>`;

  const contractionRows = toContractionRows(contractions)
    .map(
      (row, index) => `
      <tr>
        <td>${index + 1}</td>
        <td>${escapeHtml(formatDateTime(row.start))}</td>
        <td>${formatDuration(row.durationSeconds)}</td>
        <td>${row.intervalSeconds === null ? '' : formatDuration(row.intervalSeconds)}</td>
        <td>${row.intensity ?? ''}</td>
      </tr>`
    )
    .join('');

  const contractionSection = contractions.length
    ? `<table class="list">
        <thead><tr><th>#</th><th>Started</th><th>Duration</th><th>Since previous</th><th>Intensity</th></tr></thead>
        <tbody>${contractionRows}</tbody>
      </table>`
    : '<p class="empty">No contractions recorded.</p>';

  const updateSection = updates.length
    ? updates
        .map(
          (update) => `
        <div class="update">
          <div class="meta">
            ${escapeHtml(formatDateTime(update.created_at))} ·
            ${escapeHtml(humanise(update.labour_update_type))}${update.application_generated ? ' (automatic)' : ''}${update.edited ? ' · edited' : ''}
          </div>
          <div class="message">${escapeHtml(update.message)}</div>
        </div>`
        )
        .join('')
    : '<p class="empty">No updates posted.</p>';

  const circleSection = subscribers.length
    ? `<table class="list">
        <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Joined</th></tr></thead>
        <tbody>${subscribers
          .map(
            (s) => `
          <tr>
            <td>${escapeHtml(s.subscriber_name)}</td>
            <td>${escapeHtml(humanise(s.role))}</td>
            <td>${escapeHtml(humanise(s.status))}</td>
            <td>${escapeHtml(formatDate(s.created_at))}</td>
          </tr>`
          )
          .join('')}</tbody>
      </table>`
    : '<p class="empty">Nobody joined this labour.</p>';

  return `
    <section class="labour">
      <h2>${escapeHtml(labourTitle(entry))}</h2>
      ${details}
      <h3>Contractions (${contractions.length})</h3>
      ${contractionSection}
      <h3>Updates (${updates.length})</h3>
      ${updateSection}
      <h3>Your circle (${subscribers.length})</h3>
      ${circleSection}
    </section>`;
}

function renderSubscriptions(subscriptions: ExportedSubscription[]): string {
  if (!subscriptions.length) {
    return '';
  }
  const rows = subscriptions
    .map(
      (s) => `
      <tr>
        <td>${escapeHtml(s.labour_name || s.mother_name || 'A labour')}</td>
        <td>${escapeHtml(s.mother_name ?? '')}</td>
        <td>${escapeHtml(s.role ? humanise(s.role) : '')}</td>
        <td>${escapeHtml(humanise(s.status))}</td>
        <td>${escapeHtml(formatDate(s.created_at))}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="labour">
      <h2>Labours you followed (${subscriptions.length})</h2>
      <table class="list">
        <thead><tr><th>Labour</th><th>Mother</th><th>Your role</th><th>Status</th><th>Joined</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}

export function buildPrintableReport(data: UserDataExport): string {
  const body =
    data.labours.length || data.subscriptions.length
      ? data.labours.map(renderLabour).join('') + renderSubscriptions(data.subscriptions)
      : '<p class="empty">There is no labour data on your account.</p>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Fern Labour data</title>
  <style>
    @page { size: A4; margin: 16mm 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 10pt; line-height: 1.4; color: #333; margin: 0 auto; padding: 16px; max-width: 800px;
    }
    header { border-bottom: 2px solid #ff7964; padding-bottom: 8px; margin-bottom: 16px; }
    h1 { font-size: 18pt; margin: 0; color: #c94a36; }
    header p { margin: 4px 0 0; color: #777; }
    h2 { font-size: 14pt; margin: 24px 0 8px; color: #c94a36; }
    h3 { font-size: 11pt; margin: 16px 0 6px; }
    .labour { break-before: page; }
    .labour:first-of-type { break-before: auto; }
    table { width: 100%; border-collapse: collapse; }
    tr { break-inside: avoid; }
    .details th { text-align: left; width: 130px; font-weight: 600; padding: 3px 8px 3px 0; vertical-align: top; }
    .details td { padding: 3px 0; white-space: pre-wrap; }
    .list th, .list td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #eee; }
    .list th { background: #fff2ef; font-weight: 600; }
    .update { padding: 6px 0; border-bottom: 1px solid #eee; break-inside: avoid; }
    .update .meta { color: #777; font-size: 9pt; }
    .update .message { white-space: pre-wrap; }
    .empty { color: #777; font-style: italic; }
  </style>
</head>
<body>
  <header>
    <h1>Your Fern Labour data</h1>
    <p>Exported ${escapeHtml(formatDateTime(data.exported_at))}</p>
  </header>
  ${body}
</body>
</html>`;
}

export function exportFileName(data: UserDataExport, extension: string): string {
  return `fern-labour-data-${data.exported_at.slice(0, 10)}.${extension}`;
}

/** Opens the report in a new window and starts printing, so it can be saved as a PDF. */
export function openPrintableReport(data: UserDataExport): boolean {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    return false;
  }

  printWindow.document.write(buildPrintableReport(data));

  let printed = false;
  const triggerPrint = () => {
    if (printed) {
      return;
    }
    printed = true;
    printWindow.focus();
    printWindow.print();
  };
  printWindow.onload = triggerPrint;
  printWindow.document.close();
  setTimeout(triggerPrint, 500);
  return true;
}

export function downloadJson(data: UserDataExport): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(data, 'json');
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
