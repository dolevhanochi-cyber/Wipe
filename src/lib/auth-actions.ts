import { termsConsentCanShow, termsMetadata } from '@/lib/terms';
import { PUBLIC_IMAGE_CACHE_SECONDS } from '@/lib/image-cache';
import type { Session } from '@supabase/supabase-js';

import { t } from '@/i18n';
import { previousAvatarObject } from '@/lib/avatar-url';
import { preparePhotoJpeg, PhotoPrepareError } from '@/lib/prepare-photo';
import { PRODUCT_CONFIG } from '@/lib/product-config';
import { publishStrippedObject, stripStoredExif } from '@/lib/strip-stored';
import { STAGE_CONFIG } from '@/lib/stage-config';
import { mapAuthError } from '@/lib/auth-errors';
import { configMessage, getSupabaseConfigStatus } from '@/lib/env';
import { getAuthRedirect } from '@/lib/linking';
import { getSupabase } from '@/lib/supabase';
import { turnstileEnabled } from '@/lib/turnstile';
import {
  hasErrors,
  validateEmail,
  validateLogin,
  validatePassword,
  validatePasswordConfirm,
  validateSignUp,
  type SignUpInput,
} from '@/lib/validation';

export type ActionFailure = {
  ok: false;
  message: string;
  /** The account exists but its email is not confirmed yet (F01, F02). The address to resend to. */
  pendingEmail?: string;
};
export type SessionSuccess = { ok: true; session: Session };

const confirmEmailMessage = t('err.confirm_email');
const captchaMessage = t('err.captcha');
const loginNeedsConfirmMessage = t('err.login_needs_confirm');
const avatarTooLargeMessage = t('err.file_large');
const AVATAR_LIMIT_BYTES = STAGE_CONFIG.photoMaxBytes;

function missingConfig(): ActionFailure {
  return { ok: false, message: configMessage(getSupabaseConfigStatus()) };
}

export async function signUp(
  input: SignUpInput,
  captchaToken?: string | null,
): Promise<SessionSuccess | ActionFailure> {
  if (turnstileEnabled() && !captchaToken) return { ok: false, message: captchaMessage };
  const errors = validateSignUp(input);
  if (hasErrors(errors)) {
    return { ok: false, message: Object.values(errors)[0] ?? t('err.check_fields') };
  }

  if (termsConsentCanShow() && input.termsAccepted !== true) return { ok: false, message: t('err.check_fields') };

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  // Keep the typed case. The database trims and compares lower(username),
  // so this string is what handle_new_user stores.
  const username = input.username.trim();
  const email = input.email.trim();
  const profileData = { ...signUpUserData({ username, displayName: input.displayName }), ...termsMetadata(input.termsAccepted === true) };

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
        data: profileData,
        emailRedirectTo: getAuthRedirect('/'),
        ...(captchaToken ? { captchaToken } : {}),
      },
    });

    if (error) return { ok: false, message: mapAuthError(error) };
    if (!data.session) return { ok: false, message: confirmEmailMessage, pendingEmail: email };
    return { ok: true, session: data.session };
  } catch (error) {
    return { ok: false, message: mapAuthError(error) };
  }
}

export async function signIn(
  email: string,
  password: string,
  captchaToken?: string | null,
): Promise<SessionSuccess | ActionFailure> {
  const errors = validateLogin({ email, password });
  if (hasErrors(errors)) {
    return { ok: false, message: Object.values(errors)[0] ?? t('err.check_fields') };
  }

  if (turnstileEnabled() && !captchaToken) return { ok: false, message: captchaMessage };

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
    options: captchaToken ? { captchaToken } : undefined,
  });

  if (error) {
    const message = mapAuthError(error);
    return message === loginNeedsConfirmMessage
      ? { ok: false, message, pendingEmail: email.trim() }
      : { ok: false, message };
  }
  if (!data.session) return { ok: false, message: loginNeedsConfirmMessage, pendingEmail: email.trim() };
  return { ok: true, session: data.session };
}

/** Sent at sign-up. A birthdate is never included. */
export function signUpUserData(input: { username: string; displayName?: string }): {
  username: string;
  age_confirmed_16: true;
  display_name?: string;
} {
  const displayName = input.displayName?.trim() ?? '';
  return {
    username: input.username.trim(),
    age_confirmed_16: true,
    ...(displayName ? { display_name: displayName } : {}),
  };
}

export async function sendPasswordReset(
  email: string,
  captchaToken?: string | null,
): Promise<{ ok: true } | ActionFailure> {
  const emailError = validateEmail(email);
  if (emailError) return { ok: false, message: emailError };
  if (turnstileEnabled() && !captchaToken) return { ok: false, message: captchaMessage };

  const supabase = getSupabase();
  if (!supabase) return missingConfig();

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getAuthRedirect('/reset-password'),
    ...(captchaToken ? { captchaToken } : {}),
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
    void mimeType;
    const prepared = await preparePhotoJpeg(uri);
    if (prepared.bytes.byteLength > AVATAR_LIMIT_BYTES) {
      return { ok: false, message: avatarTooLargeMessage };
    }
    const { data: previousRow, error: previousError } = await supabase
      .from('profiles')
      .select('avatar_url')
      .eq('id', userId)
      .maybeSingle();
    if (previousError) return { ok: false, message: mapAuthError(previousError) };
    const previousUrl =
      previousRow && typeof previousRow.avatar_url === 'string' ? previousRow.avatar_url : null;

    // The profile stores a path inside {id}/, never the staging object.
    let path = `${userId}/avatar`;
    if (PRODUCT_CONFIG.exifServerStripRequired) {
      const stagingId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
      const stagingPath = `${userId}/${stagingId}.jpg`;
      const { error: pendingError } = await supabase.storage.from('upload-staging').upload(stagingPath, prepared.bytes, {
        contentType: 'image/jpeg',
        cacheControl: '0',
        upsert: false,
      });
      if (pendingError) return { ok: false, message: mapAuthError(pendingError) };
      try {
        path = await publishStrippedObject('avatars', userId, stagingPath);
      } catch (error) {
        await supabase.storage.from('upload-staging').remove([stagingPath]);
        if (error instanceof PhotoPrepareError) return { ok: false, message: error.message };
        return { ok: false, message: t('err.exif_strip') };
      }
    } else {
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, prepared.bytes, {
        contentType: 'image/jpeg',
        cacheControl: String(PUBLIC_IMAGE_CACHE_SECONDS),
        upsert: true,
      });
      if (uploadError) return { ok: false, message: mapAuthError(uploadError) };
      await stripStoredExif('avatars', path);
    }
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ avatar_url: path })
      .eq('id', userId);
    if (updateError) {
      if (PRODUCT_CONFIG.exifServerStripRequired) {
        await supabase.storage.from('avatars').remove([path]);
      }
      return { ok: false, message: mapAuthError(updateError) };
    }
    const previousPath = previousAvatarObject(userId, previousUrl, path);
    const leftovers = [`${userId}/avatar.jpg`, `${userId}/avatar.jpeg`, `${userId}/avatar.png`, `${userId}/avatar.webp`].filter(
      (name) => name !== path && name !== previousPath,
    );
    const retiring = [...(previousPath ? [previousPath] : []), ...leftovers];
    if (retiring.length > 0) {
      try {
        await supabase.storage.from('avatars').remove(retiring);
      } catch {
        // The profile already points at the new file.
      }
    }
    return { ok: true, url: path };
  } catch (error) {
    if (error instanceof PhotoPrepareError) return { ok: false, message: error.message };
    return { ok: false, message: mapAuthError(error) };
  }
}
