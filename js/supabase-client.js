import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://dcytngxbwhustlxbderp.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_iMetdUyHsN9JhaO7ekMDdw_IoxqkOo0';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
