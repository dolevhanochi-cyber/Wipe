-- v7.7 item 62 (decision 24, spec 11.16, audit row 19): the avatar is one of the 8 roll faces.
-- profiles.avatar_face is 1..8, default 1 (Classic). The owner changes it through the existing
-- profiles update policy; the check keeps any other value out. No photo upload is involved.
-- Not applied. The client reads this column only while PRODUCT_CONFIG.avatarFacesEnabled is true.

alter table public.profiles
  add column if not exists avatar_face smallint not null default 1;

alter table public.profiles
  drop constraint if exists profiles_avatar_face_range;

alter table public.profiles
  add constraint profiles_avatar_face_range check (avatar_face between 1 and 8);

comment on column public.profiles.avatar_face is
  'Roll face shown as the avatar (decision 24): 1 Classic .. 8 Star-struck. Default 1.';
