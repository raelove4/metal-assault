import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';

const S = 0.02;
const toX = (px) => px * S;
const toY = (py) => -py * S;

export class LightingRig {
  constructor(scene) {
    this.scene = scene;
    this.rayGroup = new THREE.Group();
    this.localLightsGroup = new THREE.Group();
    this.scene.add(this.rayGroup, this.localLightsGroup);

    this.hemi = new THREE.HemisphereLight(0xfef3c7, 0x334155, 0.9);

    // 主方向光（开启实时阴影，随相机移动保持阴影锐利）
    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 1.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 60;
    const d = 16;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0015;

    this.keyTarget = new THREE.Object3D();
    this.keyLight.target = this.keyTarget;

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.45);
    this.rimLight.position.set(-15, 6, 12);

    this.scene.add(this.hemi, this.keyLight, this.keyTarget, this.rimLight);
    this.sunOffset = new THREE.Vector3(10, 18, 14);
  }

  resolveTimeOfDay(map) {
    const override = renderConfig.get('lightingPreset');
    if (override === 'day' || override === 'night') return override;
    if (map?.timeOfDay === 'day' || map?.timeOfDay === 'night') return map.timeOfDay;
    return map?.theme === 'indoor' ? 'night' : 'day';
  }

  // 每帧跟随相机中心，确保实时阴影永远覆盖当前视野
  updateCameraFollow(camX, camY) {
    this.keyTarget.position.set(camX, camY, 0);
    this.keyLight.position.set(
      camX + this.sunOffset.x,
      camY + this.sunOffset.y,
      this.sunOffset.z
    );
  }

  apply(map) {
    const tod = this.resolveTimeOfDay(map);
    const isOutdoor = map?.theme === 'outdoor';

    this.rayGroup.clear();
    this.localLightsGroup.clear();

    if (tod === 'day') {
      // ===== 白天：强日光 + 清晰投影 + 室内外明显区分 =====
      this.scene.background = new THREE.Color(isOutdoor ? 0xd8c39e : 0x263140);
      this.hemi.color.setHex(isOutdoor ? 0xfff8e7 : 0xcbd5e1);
      this.hemi.groundColor.setHex(isOutdoor ? 0x7c6a53 : 0x334155);
      this.hemi.intensity = isOutdoor ? 0.95 : 0.72;

      this.keyLight.color.setHex(isOutdoor ? 0xfff1d0 : 0xe2e8f0);
      this.keyLight.intensity = isOutdoor ? 1.65 : 1.15;
      this.rimLight.color.setHex(0x93c5fd);
      this.rimLight.intensity = 0.35;
    } else {
      // ===== 夜晚：压低全局环境光，靠局部灯光、激光、火光撑起硬核夜战氛围 =====
      this.scene.background = new THREE.Color(isOutdoor ? 0x050912 : 0x070a10);
      this.hemi.color.setHex(0x3b82f6);
      this.hemi.groundColor.setHex(0x05080f);
      this.hemi.intensity = isOutdoor ? 0.22 : 0.16;

      this.keyLight.color.setHex(0x60a5fa); // 冷蓝月光
      this.keyLight.intensity = isOutdoor ? 0.38 : 0.18;
      this.rimLight.color.setHex(0x38bdf8);
      this.rimLight.intensity = 0.22;
    }

    this._buildAtmosphere(map, tod, isOutdoor);
  }

  _buildAtmosphere(map, tod, isOutdoor) {
    this.rayGroup.visible = renderConfig.get('godRays');
    if (!map) return;

    if (isOutdoor) {
      // 室外：天空渐变大背景板 (z = -12)
      const skyCvs = document.createElement('canvas');
      skyCvs.width = 16; skyCvs.height = 256;
      const sctx = skyCvs.getContext('2d');
      const grad = sctx.createLinearGradient(0, 0, 0, 256);
      if (tod === 'day') {
        grad.addColorStop(0, '#8fb8d8');
        grad.addColorStop(0.55, '#dfd1b4');
        grad.addColorStop(1, '#f3e5c8');
      } else {
        grad.addColorStop(0, '#03060d');
        grad.addColorStop(0.6, '#0b1528');
        grad.addColorStop(1, '#162642');
      }
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 16, 256);
      const skyTex = new THREE.CanvasTexture(skyCvs);
      const skyPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(map.width * S * 1.4, map.height * S * 2.2),
        new THREE.MeshBasicMaterial({ map: skyTex, depthWrite: false })
      );
      skyPlane.position.set(toX(map.width / 2), toY(map.height / 2), -12);
      this.rayGroup.add(skyPlane);

      // 室外斜向体积光束（白天暖阳 / 夜晚探照月光）
      const rayMat = new THREE.MeshBasicMaterial({
        color: tod === 'day' ? 0xfffbeb : 0x60a5fa,
        transparent: true,
        opacity: tod === 'day' ? 0.12 : 0.06,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      for (let x = 240; x < map.width; x += 520) {
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, map.height * S * 1.5), rayMat);
        beam.position.set(toX(x), toY(map.height * 0.45), -3.5);
        beam.rotation.z = -0.32;
        this.rayGroup.add(beam);
      }

      // 室外夜晚：在基地与中场布置少量真实局部探照点光源（形成明暗交错的战区）
      if (tod === 'night') {
        for (let x = 320; x < map.width - 200; x += 640) {
          const pl = new THREE.PointLight(0xf59e0b, 3.2, 11, 1.6);
          pl.position.set(toX(x), toY(map.groundY - 120), 1.5);
          this.localLightsGroup.add(pl);
        }
      }
    } else {
      // 室内：工矿吊灯 + 光锥 + 真实局部点光源（形成“灯下亮、角落暗”的室内 CQB 质感）
      const rayMat = new THREE.MeshBasicMaterial({
        color: tod === 'day' ? 0xe0f2fe : 0xfde68a,
        transparent: true,
        opacity: tod === 'day' ? 0.09 : 0.14,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const lampMat = new THREE.MeshBasicMaterial({ color: tod === 'day' ? 0xf8fafc : 0xfef08a });
      const hoodMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

      // 沿 1F/2F/3F 间隔布置吊灯与真实 PointLight（控制数量在 6 个以内保证高帧率）
      const step = Math.max(420, Math.floor(map.width / 5));
      for (let x = 280; x < map.width - 180; x += step) {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.45), hoodMat);
        hood.position.set(toX(x), toY(46), -1.0);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.25), lampMat);
        bulb.position.set(toX(x), toY(51), -1.0);
        const cone = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 7.2), rayMat);
        cone.position.set(toX(x), toY(51) - 3.6, -1.5);
        this.rayGroup.add(hood, bulb, cone);

        // 真实局部点光源：照亮吊灯下方区域
        const pl = new THREE.PointLight(
          tod === 'day' ? 0xe0f2fe : 0xfbbf24,
          tod === 'day' ? 1.8 : 4.2,
          12,
          1.5
        );
        pl.position.set(toX(x), toY(110), 1.4);
        this.localLightsGroup.add(pl);
      }
    }
  }

  syncVisibility() {
    this.rayGroup.visible = renderConfig.get('godRays');
  }
}