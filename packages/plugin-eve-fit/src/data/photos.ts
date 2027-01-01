/**
 * Meal photo handling for EVE Fit.
 *
 * Privacy rule: photos are sent to the vision model once (as base64 inside the
 * one-shot generation) and are NOT stored anywhere afterwards — unless the user
 * explicitly keeps one. Kept photos are copied into the plugin's private
 * document dir (`plugins/eve-fit/photos/`) and deleted with the plugin on
 * uninstall. Compression happens in the image picker (quality + size), which
 * is enough for recognition and keeps memory/battery use low.
 */
import { Directory, File, Paths } from 'expo-file-system';

const PHOTO_DIR = 'plugins/eve-fit/photos';

/** Picker options shared by camera and library flows (compression baked in). */
export const MEAL_PHOTO_PICKER_OPTIONS = {
  mediaTypes: ['images'],
  /** ~0.6 quality keeps a meal photo well under 1 MB — plenty for recognition. */
  quality: 0.6,
  allowsEditing: false,
  base64: true,
  exif: false,
} as const;

function photoDirectory(): Directory {
  return new Directory(Paths.document, PHOTO_DIR);
}

/**
 * Copies a base64 JPEG into the plugin's private photo dir.
 * Returns the file URI, or null when writing failed (the UI then proceeds
 * without a photo — recognition already happened).
 */
export async function saveKeptPhoto(base64: string, mealID: string): Promise<string | null> {
  try {
    const dir = photoDirectory();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, `${mealID}.jpg`);
    if (file.exists) file.delete();
    await file.write(base64, { encoding: 'base64' });
    return file.uri;
  } catch {
    return null;
  }
}

/**
 * Deletes a photo file by URI — the picker's temporary copy right after
 * recognition ("kasowane po rozpoznaniu") or a kept photo on meal deletion.
 * Errors are ignored (best effort).
 */
export function deletePhotoFile(uri: string | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // best effort
  }
}

/** Removes the whole photo directory (uninstall). */
export function deleteAllPhotos(): void {
  try {
    const dir = photoDirectory();
    if (dir.exists) dir.delete();
  } catch {
    // best effort
  }
}