import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';

interface Annotation {
  id: number;
  imageItemId: number;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ImageItem {
  id: number;
  fileName: string;
  url: string;
  annotations: Annotation[];
}

interface Draft {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const round2 = (n: number) => Math.round(n * 100) / 100;

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private http = inject(HttpClient);

  readonly apiUrl = 'http://localhost:5175';

  images = signal<ImageItem[]>([]);
  uploading = signal(false);
  exporting = signal(false);
  suggesting = signal(false);
  error = signal('');

  selected = signal<ImageItem | null>(null);
  annotations = signal<Annotation[]>([]);
  draft = signal<Draft | null>(null);
  label = signal('objeto');
  private start: { x: number; y: number } | null = null;

  ngOnInit() {
    this.load();
  }

  load() {
    this.http.get<ImageItem[]>(`${this.apiUrl}/images`).subscribe({
      next: (imgs) => this.images.set(imgs),
      error: () =>
        this.error.set('Não foi possível carregar as imagens. A API está rodando?'),
    });
  }

  onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;

    this.uploading.set(true);
    this.error.set('');
    let pending = files.length;

    const done = () => {
      pending--;
      if (pending === 0) {
        this.uploading.set(false);
        input.value = '';
        this.load();
      }
    };

    for (const file of files) {
      const form = new FormData();
      form.append('file', file);
      this.http.post<ImageItem>(`${this.apiUrl}/images`, form).subscribe({
        next: () => done(),
        error: () => {
          this.error.set(`Falha ao enviar ${file.name}`);
          done();
        },
      });
    }
  }

  // ----- Anotação -----

  open(img: ImageItem) {
    this.error.set('');
    this.draft.set(null);
    this.annotations.set(img.annotations ?? []);
    this.selected.set(img);
  }

  close() {
    this.selected.set(null);
    this.load();
  }

  onLabelInput(event: Event) {
    this.label.set((event.target as HTMLInputElement).value);
  }

  private point(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return {
      x: clamp((e.clientX - r.left) / r.width),
      y: clamp((e.clientY - r.top) / r.height),
    };
  }

  onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.start = this.point(e);
    this.draft.set({ x: this.start.x, y: this.start.y, width: 0, height: 0 });
  }

  onMove(e: PointerEvent) {
    if (!this.start) return;
    const p = this.point(e);
    this.draft.set({
      x: Math.min(this.start.x, p.x),
      y: Math.min(this.start.y, p.y),
      width: Math.abs(p.x - this.start.x),
      height: Math.abs(p.y - this.start.y),
    });
  }

  onUp() {
    if (!this.start) return;
    const d = this.draft();
    const sel = this.selected();
    this.start = null;
    this.draft.set(null);

    // ignora cliques sem arrastar (caixa muito pequena)
    if (!d || !sel || d.width < 0.01 || d.height < 0.01) return;

    const body = { label: this.label().trim() || 'objeto', ...d };
    this.http
      .post<Annotation>(`${this.apiUrl}/images/${sel.id}/annotations`, body)
      .subscribe({
        next: (a) => this.annotations.update((list) => [...list, a]),
        error: () => this.error.set('Falha ao salvar o rótulo.'),
      });
  }

  remove(a: Annotation) {
    this.http.delete(`${this.apiUrl}/annotations/${a.id}`).subscribe({
      next: () =>
        this.annotations.update((list) => list.filter((x) => x.id !== a.id)),
      error: () => this.error.set('Falha ao remover o rótulo.'),
    });
  }

  suggest() {
    const sel = this.selected();
    if (!sel) return;

    this.suggesting.set(true);
    this.error.set('');

    this.http
      .post<Annotation[]>(`${this.apiUrl}/images/${sel.id}/suggest`, {})
      .subscribe({
        next: (list) => {
          this.annotations.update((cur) => [...cur, ...list]);
          this.suggesting.set(false);
          if (list.length === 0) {
            this.error.set('Nenhuma caixa nova: o modelo não encontrou objetos ou eles já estão rotulados.');
          }
        },
        error: () => {
          this.error.set('Falha ao sugerir rótulos. O serviço de IA está rodando?');
          this.suggesting.set(false);
        },
      });
  }

  // ----- Exportação (formato COCO) -----

  private loadSize(url: string): Promise<{ w: number; h: number }> {
    return new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve({ w: el.naturalWidth, h: el.naturalHeight });
      el.onerror = () => reject(new Error('Falha ao carregar ' + url));
      el.src = url;
    });
  }

  async exportCoco() {
    this.exporting.set(true);
    this.error.set('');

    try {
      const imgs = this.images();

      const categories = [
        ...new Set(imgs.flatMap((i) => i.annotations.map((a) => a.label))),
      ].map((name, idx) => ({ id: idx + 1, name }));
      const categoryId = new Map(categories.map((c) => [c.name, c.id]));

      const sizes = await Promise.all(
        imgs.map((i) => this.loadSize(this.apiUrl + i.url)),
      );

      const images = imgs.map((img, idx) => ({
        id: img.id,
        file_name: img.url.split('/').pop(),
        original_name: img.fileName,
        width: sizes[idx].w,
        height: sizes[idx].h,
      }));

      const annotations = imgs.flatMap((img, idx) => {
        const { w, h } = sizes[idx];
        return img.annotations.map((a) => ({
          id: a.id,
          image_id: img.id,
          category_id: categoryId.get(a.label)!,
          bbox: [
            round2(a.x * w),
            round2(a.y * h),
            round2(a.width * w),
            round2(a.height * h),
          ],
          area: round2(a.width * w * a.height * h),
          iscrowd: 0,
        }));
      });

      const coco = { images, annotations, categories };

      const blob = new Blob([JSON.stringify(coco, null, 2)], {
        type: 'application/json',
      });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'dataset-coco.json';
      link.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      this.error.set('Falha ao exportar o dataset.');
    } finally {
      this.exporting.set(false);
    }
  }
}