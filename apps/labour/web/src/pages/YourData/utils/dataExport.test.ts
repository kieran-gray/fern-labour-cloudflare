import type {
  ContractionReadModel,
  LabourReadModel,
  LabourUpdateReadModel,
  SubscriptionReadModel,
} from '@base/clients/labour_service';
import {
  LabourPhase,
  LabourUpdateType,
  SubscriberAccessLevel,
  SubscriberContactMethod,
  SubscriberRole,
  SubscriberStatus,
} from '@base/clients/labour_service/types';
import { collectUserData, fetchAllPages, type ExportClient } from './collectUserData';
import {
  buildPrintableReport,
  escapeHtml,
  formatDuration,
  humanise,
  toContractionRows,
} from './exportFormats';

const page = <T>(data: T[], nextCursor: string | null = null) => ({
  success: true,
  data: { data, next_cursor: nextCursor, has_more: nextCursor !== null },
});

const contraction = (id: string, start: string, seconds: number): ContractionReadModel => ({
  labour_id: 'labour-1',
  contraction_id: id,
  duration: {
    start_time: start,
    end_time: new Date(new Date(start).getTime() + seconds * 1000).toISOString(),
  },
  duration_seconds: seconds,
  intensity: 5,
  created_at: start,
  updated_at: start,
});

const labour = (id: string, createdAt: string, name: string | null): LabourReadModel => ({
  labour_id: id,
  mother_id: 'user_mother',
  mother_name: 'Alex',
  current_phase: LabourPhase.COMPLETE,
  first_labour: true,
  due_date: '2026-11-01T00:00:00Z',
  labour_name: name,
  start_time: '2026-11-02T08:00:00Z',
  end_time: '2026-11-02T20:00:00Z',
  notes: 'All went well',
  created_at: createdAt,
  updated_at: createdAt,
});

const update = (id: string, createdAt: string, message: string): LabourUpdateReadModel => ({
  labour_id: 'labour-1',
  labour_update_id: id,
  labour_update_type: LabourUpdateType.STATUS_UPDATE,
  message,
  edited: false,
  application_generated: false,
  created_at: createdAt,
  updated_at: createdAt,
});

const subscriber: SubscriptionReadModel = {
  subscription_id: 'sub-1',
  labour_id: 'labour-1',
  subscriber_name: 'Sam',
  subscriber_id: 'user_secret_id',
  role: SubscriberRole.BIRTH_PARTNER,
  status: SubscriberStatus.SUBSCRIBED,
  access_level: SubscriberAccessLevel.SUPPORTER,
  contact_methods: [SubscriberContactMethod.EMAIL],
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
};

describe('fetchAllPages', () => {
  test('follows next_cursor until has_more is false', async () => {
    const cursor = btoa('2026-11-02T08:00:00Z|c-2');
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(page(['a', 'b'], cursor))
      .mockResolvedValueOnce(page(['c']));

    await expect(fetchAllPages(fetchPage, 'items')).resolves.toEqual(['a', 'b', 'c']);
    expect(fetchPage).toHaveBeenNthCalledWith(1, undefined);
    expect(fetchPage).toHaveBeenNthCalledWith(2, { id: 'c-2', updated_at: '2026-11-02T08:00:00Z' });
  });

  test('throws when a page fails', async () => {
    const fetchPage = jest.fn().mockResolvedValue({ success: false, error: 'HTTP 500' });
    await expect(fetchAllPages(fetchPage, 'contractions')).rejects.toThrow(
      "Couldn't load contractions: HTTP 500"
    );
  });
});

const makeClient = (overrides: Partial<ExportClient> = {}): ExportClient => ({
  getLabourHistory: async () => ({
    success: true,
    data: [
      { ...labour('labour-2', '2026-12-01T00:00:00Z', 'Second') },
      { ...labour('labour-1', '2026-10-01T00:00:00Z', 'First') },
    ],
  }),
  getLabour: async (id: string) => ({
    success: true,
    data: labour(id, id === 'labour-1' ? '2026-10-01T00:00:00Z' : '2026-12-01T00:00:00Z', id),
  }),
  getContractions: async () =>
    page([
      contraction('c-2', '2026-11-02T08:05:00Z', 50),
      contraction('c-1', '2026-11-02T08:00:00Z', 40),
    ]),
  getLabourUpdates: async () =>
    page([
      update('u-2', '2026-11-02T09:00:00Z', 'later'),
      update('u-1', '2026-11-02T08:00:00Z', 'earlier'),
    ]),
  getLabourSubscriptions: async () => page([subscriber]),
  getUserSubscriptions: async () => ({
    success: true,
    data: [
      {
        subscription_id: 'sub-9',
        labour_id: 'friend-labour',
        subscriber_id: 'user_mother',
        status: SubscriberStatus.REMOVED,
        created_at: '2026-09-01T00:00:00Z',
        updated_at: '2026-09-02T00:00:00Z',
      },
    ],
  }),
  getSubscribedLabours: async () => ({ success: true, data: [] }),
  getUserSubscription: async () => ({ success: false, error: 'Forbidden', status: 403 }),
  ...overrides,
});

describe('collectUserData', () => {
  test('orders labours, contractions and updates oldest first', async () => {
    const result = await collectUserData(makeClient());

    expect(result.format_version).toBe(1);
    expect(result.labours.map((l) => l.labour.labour_id)).toEqual(['labour-1', 'labour-2']);
    expect(result.labours[0].contractions.map((c) => c.contraction_id)).toEqual(['c-1', 'c-2']);
    expect(result.labours[0].updates.map((u) => u.message)).toEqual(['earlier', 'later']);
  });

  test("leaves out other users' internal ids", async () => {
    const result = await collectUserData(makeClient());
    expect(result.labours[0].subscribers[0]).not.toHaveProperty('subscriber_id');
    expect(result.labours[0].subscribers[0].subscriber_name).toBe('Sam');
  });

  test('keeps a subscription whose detail is refused', async () => {
    const result = await collectUserData(makeClient());
    expect(result.subscriptions).toEqual([
      expect.objectContaining({
        subscription_id: 'sub-9',
        status: SubscriberStatus.REMOVED,
        role: null,
        contact_methods: [],
      }),
    ]);
  });

  test('fails when a labour cannot be read', async () => {
    const client = makeClient({ getLabour: async () => ({ success: false, error: 'HTTP 502' }) });
    await expect(collectUserData(client)).rejects.toThrow("Couldn't load labour details: HTTP 502");
  });
});

describe('export formatting', () => {
  test('formatDuration', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(125)).toBe('2m 05s');
    expect(formatDuration(7380)).toBe('2h 03m');
    expect(formatDuration(-3)).toBe('0s');
  });

  test('humanise', () => {
    expect(humanise('BIRTH_PARTNER')).toBe('Birth partner');
    expect(humanise('COMPLETE')).toBe('Complete');
  });

  test('toContractionRows measures the gap between starts', () => {
    const rows = toContractionRows([
      contraction('c-1', '2026-11-02T08:00:00Z', 40),
      contraction('c-2', '2026-11-02T08:05:00Z', 50),
    ]);
    expect(rows.map((r) => r.intervalSeconds)).toEqual([null, 300]);
  });

  test('the report escapes what users typed', async () => {
    const result = await collectUserData(
      makeClient({
        getLabourHistory: async () => ({
          success: true,
          data: [labour('labour-1', '2026-10-01T00:00:00Z', '<script>x</script>')],
        }),
        getLabour: async () => ({
          success: true,
          data: labour('labour-1', '2026-10-01T00:00:00Z', '<script>x</script>'),
        }),
        getLabourUpdates: async () => page([update('u-1', '2026-11-02T08:00:00Z', '<b>hi</b>')]),
      })
    );

    const html = buildPrintableReport(result);
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain(escapeHtml('<script>x</script>'));
    expect(html).toContain('&lt;b&gt;hi&lt;/b&gt;');
  });

  test('the report says so when there is nothing to export', () => {
    const html = buildPrintableReport({
      format_version: 1,
      exported_at: '2026-12-04T10:00:00Z',
      labours: [],
      subscriptions: [],
    });
    expect(html).toContain('There is no labour data on your account.');
  });
});
