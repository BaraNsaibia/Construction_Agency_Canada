import { ApiError, type Schemas } from './client.ts';
import { forgetSignIn } from './signed-in.ts';

export const MAX_FILE = 20 * 1024 * 1024;
export const MAX_FILES = 20;
export const ACCEPTED = ['pdf', 'dwg', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

/** Problems that can be known before sending. The API looks inside the file as well. */
export function fileProblem(file: { name: string; size: number }): 'tooLarge' | 'wrongType' | undefined {
  if (!ACCEPTED.includes(file.name.split('.').pop()?.toLowerCase() ?? '')) return 'wrongType';
  return file.size > MAX_FILE ? 'tooLarge' : undefined;
}

/** Sends one file. Not `fetch`, which cannot report how much has been sent. */
export function upload<T = unknown>(path: string, file: File, onProgress: (share: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api/v1${path}`);
    request.responseType = 'json';
    request.setRequestHeader('X-Corbel-Request', '1');
    request.setRequestHeader('X-File-Name', encodeURIComponent(file.name.slice(-150)));
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    request.onerror = () => reject(new ApiError(0, 'UNREACHABLE'));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve(request.response as T);
      const code = (request.response as Partial<Schemas['ErrorResponse']> | null)?.error?.code ?? 'UNREACHABLE';
      if (code === 'NOT_SIGNED_IN') forgetSignIn();
      reject(new ApiError(request.status, code));
    };
    request.send(file);
  });
}
