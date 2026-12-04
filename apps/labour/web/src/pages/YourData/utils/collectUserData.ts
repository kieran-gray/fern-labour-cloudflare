import type {
  ApiResponse,
  ContractionReadModel,
  Cursor,
  LabourReadModel,
  LabourServiceClient,
  LabourUpdateReadModel,
  PaginatedResponse,
  QueryResponse,
  SubscriptionReadModel,
} from '@base/clients/labour_service';
import { decodeCursor } from '@base/lib/cursor';

const PAGE_SIZE = 100;
// Guards against a cursor that never terminates. 500 pages x 100 items is far beyond any real labour.
const MAX_PAGES = 500;

/** A member of the mother's circle. The subscriber's internal user id is left out on purpose. */
export type ExportedSubscriber = Omit<SubscriptionReadModel, 'subscriber_id'>;

export interface ExportedLabour {
  labour: LabourReadModel;
  contractions: ContractionReadModel[];
  updates: LabourUpdateReadModel[];
  subscribers: ExportedSubscriber[];
}

/** A labour the user followed as a birth partner, support person or loved one. */
export interface ExportedSubscription {
  subscription_id: string;
  labour_id: string;
  labour_name: string | null;
  mother_name: string | null;
  status: string;
  role: string | null;
  access_level: string | null;
  contact_methods: string[];
  created_at: string;
  updated_at: string;
}

export interface UserDataExport {
  format_version: 1;
  exported_at: string;
  labours: ExportedLabour[];
  subscriptions: ExportedSubscription[];
}

export type ExportClient = Pick<
  LabourServiceClient,
  | 'getLabourHistory'
  | 'getLabour'
  | 'getContractions'
  | 'getLabourUpdates'
  | 'getLabourSubscriptions'
  | 'getUserSubscriptions'
  | 'getSubscribedLabours'
  | 'getUserSubscription'
>;

function unwrap<T>(response: ApiResponse<T>, what: string): T {
  if (!response.success || response.data === undefined || response.data === null) {
    throw new Error(`Couldn't load ${what}${response.error ? `: ${response.error}` : ''}`);
  }
  return response.data;
}

/** Follows `next_cursor` until the API reports there is nothing more. */
export async function fetchAllPages<T>(
  fetchPage: (cursor?: Cursor) => Promise<QueryResponse<PaginatedResponse<T>>>,
  what: string
): Promise<T[]> {
  const items: T[] = [];
  let cursor: Cursor | undefined;

  for (let page = 0; page < MAX_PAGES; page++) {
    const result = unwrap(await fetchPage(cursor), what);
    items.push(...result.data);

    const next = result.next_cursor?.trim();
    if (!result.has_more || !next) {
      return items;
    }
    cursor = decodeCursor(next);
  }

  throw new Error(`Couldn't load ${what}: too many pages`);
}

const byTime = (a: string, b: string) => new Date(a).getTime() - new Date(b).getTime();

async function collectLabour(client: ExportClient, labourId: string): Promise<ExportedLabour> {
  const [labour, contractions, updates, subscribers] = await Promise.all([
    client.getLabour(labourId).then((r) => unwrap(r, 'labour details')),
    fetchAllPages((cursor) => client.getContractions(labourId, PAGE_SIZE, cursor), 'contractions'),
    fetchAllPages(
      (cursor) => client.getLabourUpdates(labourId, PAGE_SIZE, cursor),
      'labour updates'
    ),
    client.getLabourSubscriptions(labourId).then((r) => unwrap(r, 'your circle').data),
  ]);

  return {
    labour,
    contractions: [...contractions].sort((a, b) =>
      byTime(a.duration.start_time, b.duration.start_time)
    ),
    updates: [...updates].sort((a, b) => byTime(a.created_at, b.created_at)),
    subscribers: subscribers.map(({ subscriber_id: _omit, ...rest }) => rest),
  };
}

async function collectSubscriptions(client: ExportClient): Promise<ExportedSubscription[]> {
  const [statuses, labours] = await Promise.all([
    client.getUserSubscriptions().then((r) => unwrap(r, 'your subscriptions')),
    client.getSubscribedLabours().then((r) => unwrap(r, 'labours you follow')),
  ]);
  const labourById = new Map(labours.map((labour) => [labour.labour_id, labour]));

  return Promise.all(
    [...statuses]
      .sort((a, b) => byTime(a.created_at, b.created_at))
      .map(async (status) => {
        // Detail is only available while the user is still in the circle. A removed or
        // blocked subscriber is refused, so fall back to the status record alone.
        const detail = await client
          .getUserSubscription(status.labour_id)
          .then((r) => (r.success && r.data ? r.data : null))
          .catch(() => null);
        const labour = labourById.get(status.labour_id);

        return {
          subscription_id: status.subscription_id,
          labour_id: status.labour_id,
          labour_name: labour?.labour_name ?? null,
          mother_name: labour?.mother_name ?? null,
          status: status.status,
          role: detail?.role ?? null,
          access_level: detail?.access_level ?? null,
          contact_methods: detail?.contact_methods ?? [],
          created_at: status.created_at,
          updated_at: status.updated_at,
        };
      })
  );
}

/**
 * Gathers everything the API holds for the signed-in user: the labours they own (with
 * contractions, updates and circle) and the labours they have followed.
 */
export async function collectUserData(client: ExportClient): Promise<UserDataExport> {
  const history = unwrap(await client.getLabourHistory(), 'your labour history');
  const owned = [...history].sort((a, b) => byTime(a.created_at, b.created_at));

  // One labour at a time keeps the request count modest; each labour's own queries run together.
  const labours: ExportedLabour[] = [];
  for (const status of owned) {
    labours.push(await collectLabour(client, status.labour_id));
  }

  return {
    format_version: 1,
    exported_at: new Date().toISOString(),
    labours,
    subscriptions: await collectSubscriptions(client),
  };
}
