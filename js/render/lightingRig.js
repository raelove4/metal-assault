import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { buildLightItem } from './assets/propLibrary.js';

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

  updateCameraFollow(camX, camY) {
    this.keyTarget.position.set(camX, camY, 0);
    this.keyLight.position.set(camX + this.sunOffset.x, camY + this.sunOffset.y, this.sunOffset.z);
  }

  apply(map) {
    const tod = this.resolveTimeOfDay(map);
    const isNight = tod === 'night';
    const isOutdoor = map?.theme === 'outdoor';

    this.rayGroup.clear();
    this.localLightsGroup.clear();
    this.keyLight.castShadow = !!renderConfig.get('shadowsEnabled');

    if (!isNight) {
      this.scene.background = new THREE.Color(isOutdoor ? 0xd8c39e : 0x263140);
      this.hemi.color.setHex(isOutdoor ? 0xfff8e7 : 0xcbd5e1);
      this.hemi.groundColor.setHex(isOutdoor ? 0x7c6a53 : 0x334155);
      this.hemi.intensity = isOutdoor ? 0.95 : 0.72;
      this.keyLight.color.setHex(isOutdoor ? 0xfff1d0 : 0xe2e8f0);
      this.keyLight.intensity = isOutdoor ? 1.65 : 1.15;
      this.rimLight.color.setHex(0x93c5fd);
      this.rimLight.intensity = 0.35;
    } else {
      // 夜晚：保留柔和蓝月光 + 局部点光源，不再死黑看不清
      this.scene.background = new THREE.Color(isOutdoor ? 0x0b1324 : 0x0e1420);
      this.hemi.color.setHex(0x60a5fa);
      this.hemi.groundColor.setHex(0x111827);
      this.hemi.intensity = isOutdoor ? 0.42 : 0.34;
      this.keyLight.color.setHex(0x93c5fd);
      this.keyLight.intensity = isOutdoor ? 0.62 : 0.35;
      this.rimLight.color.setHex(0x38bdf8);
      this.rimLight.intensity = 0.32;
    }

    this._buildAtmosphere(map, isNight, isOutdoor);
    this._buildMapLights(map, isNight, isOutdoor);
  }

  _buildMapLights(map, isNight, isOutdoor) {
    if (!map) return;
    const enablePL = !!renderConfig.get('pointLightsEnabled');

    // 优先渲染地图编辑器里摆放的独立点光源 Item
    if (Array.isArray(map.lights) && map.lights.length > 0) {
      for (const lt of map.lights) {
        const node = buildLightItem(lt.type, isNight, enablePL);
        node.position.set(toX(lt.x), toY(lt.y), -0.9);
        this.localLightsGroup.add(node);
      }
      return;
    }

    // 未手动配置时，自动生成合理的默认点光源分布（灯具 + 应急灯/月光补光）
    const step = Math.max(420, Math.floor(map.width / 5));
    for (let x = 260; x < map.width - 160; x += step) {
      const type = isOutdoor
        ? (isNight ? 'light_lamp_cold' : 'light_moon_fill')
        : (x % 840 < 420 ? 'light_lamp_warm' : 'light_beacon_red');
      const y = isOutdoor ? (map.groundY - 160) : 54;
      const node = buildLightItem(type, isNight, enablePL);
      node.position.set(toX(x), toY(y), -0.9);
      this.localLightsGroup.add(node);
    }
  }

  _buildAtmosphere(map, isNight, isOutdoor) {
    this.rayGroup.visible = !!renderConfig.get('godRays');
    if (!map) return;

    if (isOutdoor) {
      const skyCvs = document.createElement('canvas');
      skyCvs.width = 16; skyCvs.height = 256;
      const sctx = skyCvs.getContext('2d');
      const grad = sctx.createLinearGradient(0, 0, 0, 256);
      if (!isNight) {
        grad.addColorStop(0, '#8fb8d8');
        grad.addColorStop(0.55, '#dfd1b4');
        grad.addColorStop(1, '#f3e5c8');
      } else {
        grad.addColorStop(0, '#070d1a');
        grad.addColorStop(0.6, '#13223d');
        grad.addColorStop(1, '#1e3354');
      }
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 16, 256);
      const skyPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(map.width * S * 1.4, map.height * S * 2.2),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(skyCvs), depthWrite: false })
      );
      skyPlane.position.set(toX(map.width / 2), toY(map.height / 2), -12);
      this.rayGroup.add(skyPlane);

      const rayMat = new THREE.MeshBasicMaterial({
        color: !isNight ? 0xfffbeb : 0x93c5fd,
        transparent: true,
        opacity: !isNight ? 0.12 : 0.08,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      for (let x = 240; x < map.width; x += 520) {
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, map.height * S * 1.5), rayMat);
        beam.position.set(toX(x), toY(map.height * 0.45), -3.5);
        beam.rotation.z = -0.32;
        this.rayGroup.add(beam);
      }
    } else {
      const rayMat = new THREE.MeshBasicMaterial({
        color: !isNight ? 0xe0f2fe : 0xfde68a,
        transparent: true,
        opacity: !isNight ? 0.08 : 0.13,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const step = Math.max(420, Math.floor(map.width / 5));
      for (let x = 260; x < map.width - 160; x += step) {
        const cone = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7.0), rayMat);
        cone.position.set(toX(x), toY(54) - 3.5, -1.5);
        this.rayGroup.add(cone);
      }
    }
  }

  syncVisibility() {
    this.rayGroup.visible = !!renderConfig.get('godRays');
  }
}