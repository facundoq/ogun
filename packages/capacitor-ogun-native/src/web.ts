import { WebPlugin } from '@capacitor/core';
import type {
  CompressArchiveOptions,
  DecryptFileOptions,
  EncryptFileOptions,
  ExtractArchiveOptions,
  HashFileOptions,
  HashFileResult,
  NativeFileOpResult,
  OgunNativePlugin,
} from './definitions';

export class OgunNativeWeb extends WebPlugin implements OgunNativePlugin {
  async hashFilePath(_options: HashFileOptions): Promise<HashFileResult> {
    throw this.unimplemented('OgunNative.hashFilePath is only available on native iOS/Android.');
  }

  async encryptFilePath(_options: EncryptFileOptions): Promise<NativeFileOpResult> {
    throw this.unimplemented('OgunNative.encryptFilePath is only available on native iOS/Android.');
  }

  async decryptFilePath(_options: DecryptFileOptions): Promise<NativeFileOpResult> {
    throw this.unimplemented('OgunNative.decryptFilePath is only available on native iOS/Android.');
  }

  async compressArchivePaths(_options: CompressArchiveOptions): Promise<NativeFileOpResult> {
    throw this.unimplemented(
      'OgunNative.compressArchivePaths is only available on native iOS/Android.',
    );
  }

  async extractArchivePath(_options: ExtractArchiveOptions): Promise<NativeFileOpResult> {
    throw this.unimplemented(
      'OgunNative.extractArchivePath is only available on native iOS/Android.',
    );
  }
}
