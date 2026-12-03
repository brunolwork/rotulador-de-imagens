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
  error = signal('');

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
}