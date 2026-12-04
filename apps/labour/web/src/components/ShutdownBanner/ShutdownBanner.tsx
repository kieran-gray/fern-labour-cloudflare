import { useState } from 'react';
import { SHUTDOWN_DATE_LABEL } from '@base/config/shutdown';
import { appRoutes } from '@base/lib/constants';
import { IconInfoCircle } from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import { Alert, Anchor, Box } from '@mantine/core';

const DISMISSED_KEY = 'fern-shutdown-banner-dismissed';

function wasDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

interface ShutdownBannerProps {
  /** Signed-out pages say sign-ups are closed instead of linking to the data download. */
  signedOut?: boolean;
}

/**
 * Tells users the service is closing. Dismissing hides it until the next visit, so it stays
 * out of the way during a labour.
 */
export function ShutdownBanner({ signedOut }: ShutdownBannerProps) {
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(wasDismissed);

  if (dismissed) {
    return null;
  }

  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Storage can be unavailable (private browsing); the banner then returns on reload.
    }
  };

  return (
    <Box w="100%" maw={1050} mx="auto" px={{ base: 15, sm: 'md' }} pt="sm">
      <Alert
        variant="light"
        color="pink"
        radius="lg"
        icon={<IconInfoCircle size={20} />}
        withCloseButton
        closeButtonLabel="Dismiss"
        onClose={dismiss}
        styles={{ message: { fontSize: 'var(--mantine-font-size-sm)' } }}
      >
        <strong>Fern Labour is closing on {SHUTDOWN_DATE_LABEL}.</strong>{' '}
        {signedOut ? (
          <>We are no longer accepting new sign-ups.</>
        ) : (
          <>
            You can keep using the app until then.
            {pathname !== appRoutes.yourData && (
              <>
                {' '}
                <Anchor component={Link} to={appRoutes.yourData} fw={600} inherit>
                  Download your data
                </Anchor>
              </>
            )}
          </>
        )}
      </Alert>
    </Box>
  );
}
