import { Injectable } from '@nestjs/common';
import { AppConfigService } from '@FrameForge-api/config';
import type { FileStructure } from '@FrameForge-api/shared';
import {
  v2 as cloudinary,
  DeleteApiResponse,
  UploadApiResponse,
} from 'cloudinary';
import { CustomHttpException } from '@FrameForge-api/utils';
import { Readable } from 'stream';

@Injectable()
export class CloudinaryService {
  constructor(private readonly appConfigService: AppConfigService) {
    const { cloudName, cloudinaryApiKey, cloudinaryApiSecret } =
      this.appConfigService.cloudinaryConfig;
    cloudinary.config({
      cloud_name: cloudName,
      api_key: cloudinaryApiKey,
      api_secret: cloudinaryApiSecret,
      secure: true,
    });
  }

  async uploadImage(file: FileStructure): Promise<UploadApiResponse> {
    try {
      const result = await new Promise<UploadApiResponse>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'frameforge', resource_type: 'image' },
          (error, result) => {
            if (error) {
              return reject(error);
            }
            resolve(result as UploadApiResponse);
          },
        );

        const readable = this.bufferToReadable(file.buffer);
        readable.pipe(uploadStream);
      });

      if (!result || !result.secure_url) {
        throw new CustomHttpException(
          'Cloudinary upload failed: no URL returned',
          500,
          'CLOUDINARY_ERROR',
        );
      }
      return result;
    } catch (error) {
      if (error instanceof CustomHttpException) throw error;
      throw new CustomHttpException(
        'Failed to upload image to Cloudinary',
        500,
        'CLOUDINARY_ERROR',
        (error as Error)?.message,
      );
    }
  }

  async uploadMultipleImages(
    files: FileStructure[],
  ): Promise<UploadApiResponse[]> {
    if (!files || files.length === 0) {
      throw new CustomHttpException(
        'No files provided for upload',
        400,
        'NO_FILES',
      );
    }

    const uploadPromises = files.map((file) => this.uploadImage(file));
    try {
      const results = await Promise.all(uploadPromises);
      return results;
    } catch (error) {
      throw new CustomHttpException(
        'Failed to upload multiple images',
        500,
        'CLOUDINARY_ERROR',
        (error as Error)?.message,
      );
    }
  }

  async deleteImage(publicId: string): Promise<DeleteApiResponse> {
    try {
      const result = await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
      });

      if (result.result !== 'ok' && result.result !== 'not found') {
        throw new CustomHttpException(
          `Cloudinary deletion failed: ${result.result}`,
          500,
          'CLOUDINARY_ERROR',
        );
      }

      return result;
    } catch (error) {
      if (error instanceof CustomHttpException) throw error;
      throw new CustomHttpException(
        'Failed to delete image from Cloudinary',
        500,
        'CLOUDINARY_ERROR',
        (error as Error)?.message,
      );
    }
  }

  async deleteMultipleImages(publicIds: string[]): Promise<void> {
    if (!publicIds || publicIds.length === 0) return;
    try {
      await Promise.all(publicIds.map((id) => this.deleteImage(id)));
    } catch (error) {
      throw new CustomHttpException(
        'Failed to delete multiple images from Cloudinary',
        500,
        'CLOUDINARY_ERROR',
        (error as Error)?.message,
      );
    }
  }

  private bufferToReadable(buffer: Buffer): Readable {
    return Readable.from(buffer);
  }
}
