import type { Cursor } from '@base/clients/labour_service';

/**
 * The API returns `next_cursor` as base64("<updated_at>|<id>").
 */
export function decodeCursor(cursorString: string): Cursor {
  try {
    const decoded = atob(cursorString);
    const [updatedAt, id] = decoded.split('|');
    return { id, updated_at: updatedAt };
  } catch {
    throw new Error('Invalid cursor format');
  }
}
