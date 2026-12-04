export type Profile = {
  id: string;
  username: string;
  avatar_url: string | null;
  is_admin: boolean;
  locale: 'he' | 'en' | null;
  created_at: string;
  updated_at: string;
};
