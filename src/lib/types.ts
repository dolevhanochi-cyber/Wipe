export type Profile = {
  id: string;
  username: string;
  avatar_url: string | null;
  /** Decision 24. Present only while avatarFacesEnabled. */
  avatar_face?: number;
  is_admin: boolean;
  locale: 'he' | 'en' | null;
  created_at: string;
  updated_at: string;
};
