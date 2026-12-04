import { useMemo, useState } from 'react';
import { LabourServiceClient } from '@base/clients/labour_service';
import { Card } from '@base/components/Cards/Card';
import { SHUTDOWN_DATE_LABEL } from '@base/config/shutdown';
import { useAuth } from '@clerk/clerk-react';
import { AppShell } from '@components/AppShell';
import { IconAlertCircle, IconDownload, IconFileTypePdf, IconJson } from '@tabler/icons-react';
import { Alert, Button, Group, List, Space, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { collectUserData, type UserDataExport } from './utils/collectUserData';
import { downloadJson, openPrintableReport } from './utils/exportFormats';
import baseClasses from '@styles/base.module.css';

type ExportState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: UserDataExport }
  | { status: 'error'; message: string };

/**
 * A client without the WebSocket: the socket is bound to one labour's room, and the export
 * reads every labour the user has, so every query goes over HTTP.
 */
function useHttpLabourClient() {
  const { getToken } = useAuth();
  return useMemo(
    () =>
      new LabourServiceClient({
        baseUrl: import.meta.env.VITE_LABOUR_SERVICE_URL || '',
        getAccessToken: async () => {
          try {
            return await getToken();
          } catch {
            return null;
          }
        },
      }),
    [getToken]
  );
}

function summarise(data: UserDataExport): string {
  const contractions = data.labours.reduce((sum, l) => sum + l.contractions.length, 0);
  const updates = data.labours.reduce((sum, l) => sum + l.updates.length, 0);
  const parts = [
    `${data.labours.length} ${data.labours.length === 1 ? 'labour' : 'labours'}`,
    `${contractions} ${contractions === 1 ? 'contraction' : 'contractions'}`,
    `${updates} ${updates === 1 ? 'update' : 'updates'}`,
  ];
  if (data.subscriptions.length) {
    parts.push(
      `${data.subscriptions.length} ${data.subscriptions.length === 1 ? 'labour' : 'labours'} you followed`
    );
  }
  return parts.join(', ');
}

export const YourDataPage = () => {
  const client = useHttpLabourClient();
  const [state, setState] = useState<ExportState>({ status: 'idle' });

  const prepare = async () => {
    setState({ status: 'loading' });
    try {
      setState({ status: 'ready', data: await collectUserData(client) });
    } catch (error) {
      setState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Something went wrong',
      });
    }
  };

  const savePdf = (data: UserDataExport) => {
    if (!openPrintableReport(data)) {
      notifications.show({
        title: 'Pop-up blocked',
        message: 'Please allow pop-ups for this site, then try again.',
        color: 'yellow',
        autoClose: 5000,
      });
    }
  };

  const description = (
    <>
      Fern Labour is closing on {SHUTDOWN_DATE_LABEL}. Download a copy of your data before then.
      After that date, your account and all labour data will be permanently deleted.
    </>
  );

  return (
    <AppShell>
      <div className={baseClasses.flexPageColumn}>
        <Card title="Download your data" description={description}>
          <Space h="md" />
          <Stack gap="md">
            <div>
              <Text size="sm" fw={500} mb={4}>
                Your download includes:
              </Text>
              <List size="sm" spacing={2}>
                <List.Item>Each labour you tracked, with its due date, times and notes</List.Item>
                <List.Item>Every contraction: start time, duration, gap and intensity</List.Item>
                <List.Item>The updates and private notes you posted</List.Item>
                <List.Item>Who was in your circle, and any labours you followed</List.Item>
              </List>
            </div>

            {state.status !== 'ready' && (
              <Group>
                <Button
                  leftSection={<IconDownload size={18} />}
                  radius="xl"
                  size="md"
                  loading={state.status === 'loading'}
                  onClick={prepare}
                >
                  Prepare my data
                </Button>
              </Group>
            )}

            {state.status === 'ready' && (
              <>
                <Text size="sm" className={baseClasses.description}>
                  Ready: {summarise(state.data)}.
                </Text>
                <Group>
                  <Button
                    leftSection={<IconFileTypePdf size={18} />}
                    radius="xl"
                    size="md"
                    onClick={() => savePdf(state.data)}
                  >
                    Save as PDF
                  </Button>
                  <Button
                    leftSection={<IconJson size={18} />}
                    variant="light"
                    radius="xl"
                    size="md"
                    onClick={() => downloadJson(state.data)}
                  >
                    Download JSON
                  </Button>
                </Group>
                <Text size="xs" className={baseClasses.description}>
                  The PDF is easiest to read and print. The JSON file contains the same data in a
                  format other apps can import.
                </Text>
              </>
            )}

            {state.status === 'error' && (
              <Alert
                color="red"
                variant="light"
                radius="lg"
                icon={<IconAlertCircle size={18} />}
                title="We couldn't prepare your data"
              >
                {state.message}. Please try again. If it keeps failing, contact us and we'll send
                you a copy.
              </Alert>
            )}
          </Stack>
        </Card>
      </div>
    </AppShell>
  );
};
