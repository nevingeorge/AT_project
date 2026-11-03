// Deletes the files queued in public.storage_cleanup (files of deleted
// posts and messages), through the Storage API. Run on a schedule; see README.
import { createClient } from 'npm:@supabase/supabase-js@2';

const secretKey =
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, secretKey);

Deno.serve(async () => {
  const { data: queued, error } = await supabase.from('storage_cleanup').select('id, bucket, path').limit(1000);
  if (error) return new Response(error.message, { status: 500 });

  const buckets = new Map<string, { ids: number[]; paths: string[] }>();
  for (const row of queued) {
    const entry = buckets.get(row.bucket) ?? { ids: [], paths: [] };
    entry.ids.push(row.id);
    entry.paths.push(row.path);
    buckets.set(row.bucket, entry);
  }
  // Only clear a bucket's rows once its files are gone, so failures retry.
  for (const [bucket, { ids, paths }] of buckets) {
    const removed = await supabase.storage.from(bucket).remove(paths);
    if (removed.error) return new Response(removed.error.message, { status: 500 });
    await supabase.from('storage_cleanup').delete().in('id', ids);
  }
  return new Response(`Deleted ${queued.length} files`);
});
