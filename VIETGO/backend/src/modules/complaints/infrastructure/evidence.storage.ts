import { Injectable } from '@nestjs/common';
import { mkdir, open, realpath, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiException } from '../../../common/filters/api-exception.filter.js';

const vietgoSource = fileURLToPath(new URL('../../../../../', import.meta.url));

@Injectable()
export class EvidenceStorage {
  private async path(key: string, createDirectory = false) {
    if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid evidence storage key');
    const configured = process.env.COMPLAINT_EVIDENCE_DIR;
    if (!configured || !isAbsolute(configured)) {
      throw new ApiException(503, 'SERVICE_UNAVAILABLE', 'Kho chứng từ riêng tư chưa được cấu hình');
    }
    // Source and dist have different depth. Both resolve outside the repository's working tree.
    const source = resolve(vietgoSource, vietgoSource.endsWith(`${sep}backend${sep}`) ? '../..' : '..');
    const assertOutsideProject = (path: string) => {
      const fromSource = relative(source, path);
      if (!fromSource || (!isAbsolute(fromSource) && fromSource !== '..' && !fromSource.startsWith(`..${sep}`))) {
        throw new ApiException(503, 'SERVICE_UNAVAILABLE', 'Kho chứng từ phải nằm ngoài thư mục dự án');
      }
    };
    assertOutsideProject(resolve(configured));
    if (createDirectory) await mkdir(configured, { recursive: true, mode: 0o700 });
    const root = await realpath(configured);
    assertOutsideProject(root);
    return join(root, key);
  }

  async write(key: string, contents: Buffer) {
    const path = await this.path(key, true);
    const file = await open(path, 'wx', 0o600);
    try {
      try {
        await file.writeFile(contents);
      } finally {
        await file.close();
      }
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
  }

  async read(key: string, expectedSize: bigint) {
    const path = await this.path(key);
    // The private directory must be writable only by the backend identity.
    if (await realpath(path) !== path) throw new Error('Evidence path is redirected');
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await file.stat({ bigint: true });
      if (!info.isFile() || info.size !== expectedSize) throw new Error('Evidence file size mismatch');
      return await file.readFile();
    } finally {
      await file.close();
    }
  }

  async remove(key: string) {
    await unlink(await this.path(key));
  }
}
