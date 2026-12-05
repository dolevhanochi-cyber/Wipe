import type { Session } from '@supabase/supabase-js';

import { t } from '@/i18n';
import { STAGE_CONFIG } from '@/lib/stage-config';
import { mapAuthError } from '@/lib/auth-errors';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { getAuthRedirect } from '@/lib/linking';
import { restoreAccountOnSignIn } from '@/lib/account-deletion';
import { getSupabase } from '@/lib/supabase';
import {
  hasErrors,
  validateEmail,
  validateLogin,
  validatePassword,
  validatePasswordConfirm,
  validateSignUp,
  type SignUpInput,
} from '@/lib/validation';

export type ActionFailure = { ok: false; message: string };
export type SessionSuccess = { ok: true; session: Session };

const confirmEmailMessage = t('err.confirm_email');
const loginNeedsConfirmMessage = t('err.login_needs_confirm');
const avatarTooLargeMessage = t('err.file_large');
const AVATAR_LIMIT_BYTES = STAGE_CONFIG.photoMaxBytes;

function missingConfig(): ActionFailure {
  return { ok: false, message: configMessage(getSupabaseConfigStatus()) };
}

export async function signUp(input: SignUpInput): Promise<SessionSuccess | ActionFailure> {
  const errors = validateSignUp(input);
  if (hasErrors(errors)) {
    return { ok: false, message: Object.values(errors)[0] ?? t('err.check_fields') };
  }

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  // Keep the typed case. The database trims and compares lower(username),
  // so this string is what handle_new_user stores.
  const username = input.username.trim();
  const email = input.email.trim();
  const displayName = input.displayName?.trim() ?? '';

  try {
    const { data: available, error: availableError } = await supabase.rpc('username_available', {
      candidate: username,
    });
    if (availableError) return { ok: false, message: mapAuthError(availableError) };
    if (!available) return { ok: false, message: t('err.username_taken') };

    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          username,
          age_confirmed_16: true,
          ...(displayName ? { display_name: displayName } : {}),
        },
        emailRedirectTo: getAuthRedirect('/'),
      },
    });

    if (error) return { ok: false, message: mapAuthError(error) };
    if (!data.session) return { ok: false, message: confirmEmailMessage };
    return { ok: true, session: data.session };
  } catch (error) {
    return { ok: false, message: mapAuthError(error) };
  }
}

export async function signIn(
  email: string,
  password: string,
): Promise<SessionSuccess | ActionFailure> {
  const errors = validateLogin({ email, password });
  if (hasErrors(errors)) {
    return { ok: false, message: Object.values(errors)[0] ?? t('err.check_fields') };
  }

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) return { ok: false, message: mapAuthError(error) };
  if (!data.session) return { ok: false, message: loginNeedsConfirmMessage };
  await restoreAccountOnSignIn();
  return { ok: true, session: data.session };
}

export async function sendPasswordReset(email: string): Promise<{ ok: true } | ActionFailure> {
  const emailError = validateEmail(email);
  if (emailError) return { ok: false, message: emailError };

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getAuthRedirect('/reset-password'),
  });

  if (error) return { ok: false, message: mapAuthError(error) };
  return { ok: true };
}

export async function updatePassword(
  password: string,
  confirm: string,
): Promise<{ ok: true } | ActionFailure> {
  const passwordError = validatePassword(password);
  if (passwordError) return { ok: false, message: passwordError };
  const confirmError = validatePasswordConfirm(password, confirm);
  if (confirmError) return { ok: false, message: confirmError };

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, message: mapAuthError(error) };
  return { ok: true };
}

export async function uploadAvatar(
  userId: string,
  uri: string,
  mimeType: string | null | undefined,
): Promise<{ ok: true; url: string } | ActionFailure> {
  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  try {
    const type = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
    const response = await fetch(uri);
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > AVATAR_LIMIT_BYTES) {
      return { ok: false, message: avatarTooLargeMessage };
    }
    // One object per user. Older uploads used avatar.jpg / avatar.png.
    const path = `${userId}/avatar`;
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, buffer, {
      contentType: type,
      upsert: true,
    });
    if (uploadError) return { ok: false, message: mapAuthError(uploadError) };
    await supabase.storage
      .from('avatars')
      .remove([
        `${userId}/avatar.jpg`,
        `${userId}/avatar.jpeg`,
        `${userId}/avatar.png`,
        `${userId}/avatar.webp`,
      ]);

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    const avatarUrl = `${data.publicUrl}?v=${Date.now()}`;
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: avatarUrl })
      .eq('id', userId);
    if (updateError) return { ok: false, message: mapAuthError(updateError) };
    return { ok: true, url: avatarUrl };
  } catch (error) {
    return { ok: false, message: mapAuthError(error) };
  }
}
