export class MutableUtcClock {
  constructor(private instant = Date.parse('2026-10-29T10:00:00.000Z')) {}
  now(): Date {
    return new Date(this.instant);
  }
  set(instant: number): void {
    this.instant = instant;
  }
  advance(milliseconds: number): void {
    this.instant += milliseconds;
  }
}

// Synchronizes real HTTP requests at the client boundary, not service methods.
export class RequestBarrier {
  private arrivals = 0;
  private release!: () => void;
  private readonly ready = new Promise<void>((resolve) => {
    this.release = resolve;
  });
  constructor(private readonly participants: number) {
    if (participants < 1) throw new Error('W00_INVALID_BARRIER');
  }
  async wait(): Promise<void> {
    this.arrivals += 1;
    if (this.arrivals === this.participants) this.release();
    if (this.arrivals > this.participants)
      throw new Error('W00_BARRIER_REUSED');
    await this.ready;
  }
}

export class TestStorage {
  readonly objects = new Map<string, Buffer>();
  failNextUpload = false;
  failNextRemove = false;
  upload(
    buffer: Buffer,
    bucket: string,
    destinationKey: string,
  ): Promise<string> {
    if (this.failNextUpload) {
      this.failNextUpload = false;
      return Promise.reject(new Error('W00_SYNTHETIC_STORAGE_FAILURE'));
    }
    const key = `${bucket}/${destinationKey}`;
    this.objects.set(key, Buffer.from(buffer));
    return Promise.resolve(`/w00-test-storage/${key}`);
  }
  readonly provider = 'LOCAL';
  isConfigured(): boolean {
    return true;
  }
  async read(
    bucket: string,
    destinationKey: string,
    visibility?: string,
  ): Promise<Buffer> {
    await Promise.resolve();
    void visibility;
    const key = `${bucket}/${destinationKey}`;
    const value = this.objects.get(key);
    if (!value) throw new Error('W00_STORAGE_NOT_FOUND');
    return Buffer.from(value);
  }
  async remove(
    bucket: string,
    destinationKey: string,
    visibility?: string,
  ): Promise<void> {
    await Promise.resolve();
    void visibility;
    if (this.failNextRemove) {
      this.failNextRemove = false;
      throw new Error('W00_SYNTHETIC_REMOVE_FAILURE');
    }
    const key = `${bucket}/${destinationKey}`;
    this.objects.delete(key);
  }
  async exists(
    bucket: string,
    destinationKey: string,
    visibility?: string,
  ): Promise<boolean> {
    await Promise.resolve();
    void visibility;
    const key = `${bucket}/${destinationKey}`;
    return this.objects.has(key);
  }
  async healthCheck(): Promise<boolean> {
    await Promise.resolve();
    return true;
  }
  clear(): void {
    this.objects.clear();
  }
}
