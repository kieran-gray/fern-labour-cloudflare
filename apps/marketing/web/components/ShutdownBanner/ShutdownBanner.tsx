import { IconInfoCircle } from '@tabler/icons-react';
import { Anchor, Text } from '@mantine/core';
import { SHUTDOWN_DATE_LABEL } from '@/config/shutdown';
import classes from './ShutdownBanner.module.css';

const APP_URL = process.env.NEXT_PUBLIC_APP_LABOUR_WEB_URL || 'https://app.fernlabour.com';

export function ShutdownBanner() {
  return (
    <aside className={classes.banner} aria-label="Fern Labour is closing">
      <div className={classes.inner}>
        <IconInfoCircle size={20} className={classes.icon} aria-hidden />
        <Text size="sm" className={classes.text}>
          <strong>Fern Labour is closing on {SHUTDOWN_DATE_LABEL}.</strong> We are no longer
          accepting new sign-ups. Existing users can keep using the app until then and{' '}
          <Anchor href={`${APP_URL}/your-data`} inherit className={classes.link}>
            download their data
          </Anchor>
          . Thank you to everyone who used Fern Labour.
        </Text>
      </div>
    </aside>
  );
}
