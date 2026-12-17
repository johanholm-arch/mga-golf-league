// Tee time reminders: Netlify runs this every 10 minutes and it sends the reminders that are due
// (see netlify/lib/push.mjs). Scheduled functions only run on the published site, not in previews.
import { getStore } from '@netlify/blobs';
import { runReminders } from '../lib/push.mjs';

export default async () => {
  const r = await runReminders(getStore({ name: 'mga', consistency: 'strong' }));
  if (r.due) console.log(`Tee time reminders: ${r.sent} of ${r.due} sent`);
  return new Response('ok');
};

export const config = { schedule: '*/10 * * * *' };
