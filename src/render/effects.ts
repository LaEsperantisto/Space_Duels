import * as THREE from 'three';

import { starSprite } from './textures.ts';

interface EffectItem {
  object: THREE.Object3D;
  ttl: number;
  life: number;
  kind: 'flash' | 'light' | 'tracer' | 'ring';
}

const MAX_SPARKS = 300;

/**
 * Tracers, impact flashes, sparks and restore rings. Colours come in as
 * numbers so this layer knows nothing about the rules.
 */
export class Effects {
  private items: EffectItem[] = [];
  private sparks: THREE.Points | null = null;
  private position = new Float32Array(MAX_SPARKS * 3);
  private velocity = new Float32Array(MAX_SPARKS * 3);
  private life = new Float32Array(MAX_SPARKS);

  constructor(private scene: THREE.Scene) {}

  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const length = Math.max(0.2, from.distanceTo(to));
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, length, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.add(mesh, 0.5, 'tracer');
  }

  flash(at: THREE.Vector3, color: number): void {
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 16, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    sphere.position.copy(at);
    this.add(sphere, 0.35, 'flash');

    const light = new THREE.PointLight(color, 6, 9, 2);
    light.position.copy(at);
    this.add(light, 0.3, 'light');

    this.burst(at, color);
  }

  /** Shield-like ripple for a hit that was shrugged off. */
  shield(at: THREE.Vector3, color = 0x9fd4ff): void {
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 16, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    shell.position.copy(at);
    this.add(shell, 0.4, 'flash');
  }

  ring(at: THREE.Vector3, color = 0x63e08c): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.3, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(at);
    this.add(ring, 0.45, 'ring');
  }

  burst(at: THREE.Vector3, color: number): void {
    if (!this.sparks) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
      this.sparks = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({ size: 0.13, map: starSprite(), transparent: true, depthWrite: false }),
      );
      this.scene.add(this.sparks);
    }
    (this.sparks.material as THREE.PointsMaterial).color = new THREE.Color(color);
    for (let i = 0; i < 26; i++) {
      const slot = Math.floor(Math.random() * MAX_SPARKS);
      this.position[slot * 3] = at.x;
      this.position[slot * 3 + 1] = at.y;
      this.position[slot * 3 + 2] = at.z;
      this.velocity[slot * 3] = (Math.random() - 0.5) * 3;
      this.velocity[slot * 3 + 1] = Math.random() * 2.4;
      this.velocity[slot * 3 + 2] = (Math.random() - 0.5) * 3;
      this.life[slot] = 0.55 + Math.random() * 0.25;
    }
  }

  private add(object: THREE.Object3D, ttl: number, kind: EffectItem['kind']): void {
    this.scene.add(object);
    this.items.push({ object, ttl, life: 0, kind });
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.life += dt;
      const t = Math.min(1, item.life / item.ttl);
      if (item.kind === 'flash' || item.kind === 'ring') {
        const mesh = item.object as THREE.Mesh;
        mesh.scale.setScalar(1 + t * 2.4);
        (mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - t));
      } else if (item.kind === 'light') {
        (item.object as THREE.PointLight).intensity = Math.max(0, 6 * (1 - t));
      } else {
        ((item.object as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - t));
      }
      if (item.life >= item.ttl) {
        this.scene.remove(item.object);
        const mesh = item.object as THREE.Mesh;
        mesh.geometry?.dispose();
        this.items.splice(i, 1);
      }
    }

    if (!this.sparks) return;
    let alive = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (this.life[i] <= 0) continue;
      alive = true;
      this.life[i] -= dt;
      this.position[i * 3] += this.velocity[i * 3] * dt;
      this.position[i * 3 + 1] += this.velocity[i * 3 + 1] * dt;
      this.position[i * 3 + 2] += this.velocity[i * 3 + 2] * dt;
      this.velocity[i * 3 + 1] -= dt * 2.2;
    }
    if (alive) {
      (this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  clear(): void {
    for (const item of this.items) this.scene.remove(item.object);
    this.items = [];
  }
}
