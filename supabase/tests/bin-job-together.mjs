// מגן L-22: the stage job and the client recycle bin flag are on only together; and M-9's guard.
import { setup } from './social-harness.mjs';

const { check, su, done } = await setup();
const flags = async () =>
  (await su(`select stage_job_enabled as job, recycle_bin_client_live as bin, stage_expiry_enabled as expiry, photo_quarantine_enabled as quarantine from public.product_config`)).rows[0];

const start = await flags();
check('everything is off by default', !start.job && !start.bin && !start.expiry && !start.quarantine, JSON.stringify(start));

const jobOnly = await su(`update public.product_config set stage_job_enabled = true`);
check('the stage job cannot be on without the client bin flag', (jobOnly.error || '').includes('product_config_bin_and_job_together'), jobOnly.error || 'updated');
const binOnly = await su(`update public.product_config set recycle_bin_client_live = true`);
check('the client bin flag cannot be on without the stage job', (binOnly.error || '').includes('product_config_bin_and_job_together'), binOnly.error || 'updated');
const both = await su(`update public.product_config set stage_job_enabled = true, recycle_bin_client_live = true`);
check('both on in one statement works', !both.error, both.error || '');
const offJob = await su(`update public.product_config set stage_job_enabled = false`);
check('the job cannot be turned off alone', (offJob.error || '').includes('product_config_bin_and_job_together'), offJob.error || 'updated');
const offBoth = await su(`update public.product_config set stage_job_enabled = false, recycle_bin_client_live = false`);
check('both off in one statement works', !offBoth.error, offBoth.error || '');

// The full flag order: quarantine → expiry; bin + job together. Each wrong step is refused.
const expiryFirst = await su(`update public.product_config set stage_expiry_enabled = true`);
check('expiry first is refused (needs the quarantine step)', Boolean(expiryFirst.error));
const order = await su(`update public.product_config set photo_quarantine_enabled = true`);
check('step 1: quarantine on (private bucket exists)', !order.error, order.error || '');
const step2 = await su(`update public.product_config set stage_job_enabled = true, recycle_bin_client_live = true`);
check('step 2: job + client bin together', !step2.error, step2.error || '');
const step3 = await su(`update public.product_config set stage_expiry_enabled = true`);
check('step 3: expiry on', !step3.error, step3.error || '');
done('BIN + JOB TOGETHER OK');
