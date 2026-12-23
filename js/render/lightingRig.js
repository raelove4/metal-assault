import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';

const S = 0.02;
const toX = (px) => px * S;
const toY = (py) => -py * S;

export class LightingRig {
  constructor(scene) {
    this.scene = scene;
    this.rayGroup = new THREE.Group();
    this.scene.add(this.rayGroup);

    this.hemi = new THREE.HemisphereLight(0xfef3c7, 0x334155, 0.9);
    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 1.45);
    this.keyLight.position.set(16, 26, 22);
    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    this.rimLight.position.set(-18, 6, 14);

    this.scene.add(this.hemi, this.keyLight, this.rimLight);
  }

  resolveTimeOfDay(map) {
    const override = renderConfig.get('lightingPreset');
    if (override === 'day' || override === 'night') return override;
    if (map?.timeOfDay === 'day' || map?.timeOfDay === 'night') return map.timeOfDay;
    return map?.theme === 'indoor' ? 'night' : 'day';
  }

  apply(map) {
    const tod = this.resolveTimeOfDay(map);
    const isOutdoor = map?.theme === 'outdoor';

    if (tod === 'day') {
      // 白天：明亮暖沙/冷蓝工业底色，确保粗黑描边和角色剪影极度锐利
      this.scene.background = new THREE.Color(isOutdoor ? 0xd9c7a3 : 0x384659);
      this.hemi.color.setHex(isOutdoor ? 0xfff8e7 : 0xe2e8f0);
      this.hemi.groundColor.setHex(isOutdoor ? 0x8c7b65 : 0x475569);
      this.hemi.intensity = isOutdoor ? 1.15 : 1.05;

      this.keyLight.color.setHex(isOutdoor ? 0xfff3d6 : 0xffffff);
      this.keyLight.intensity = 1.45;
      this.rimLight.color.setHex(0x93c5fd);
      this.rimLight.intensity = 0.5;
    } else {
      // 夜晚：高对比战术夜战（背景保持中暗蓝灰而非死黑，保证描边与角色可读性）
      this.scene.background = new THREE.Color(isOutdoor ? 0x162238 : 0x1e293b);
      this.hemi.color.setHex(0x93c5fd);
      this.hemi.groundColor.setHex(0x1e293b);
      this.hemi.intensity = 0.85;

      this.keyLight.color.setHex(0xdbeafe);
      this.keyLight.intensity = 1.15;
      this.rimLight.color.setHex(0xf59e0b); // 暖橙侧逆光勾勒战术剪影
      this.rimLight.intensity = 0.65;
    }

    this._buildAtmosphereRays(map, tod, isOutdoor);
  }

  _buildAtmosphereRays(map, tod, isOutdoor) {
    this.rayGroup.clear();
    this.rayGroup.visible = renderConfig.get('godRays');
    if (!map) return;

    const rayMat = new THREE.MeshBasicMaterial({
      color: tod === 'day' ? 0xfffbeb : (isOutdoor ? 0x93c5fd : 0xfde68a),
      transparent: true,
      opacity: tod === 'day' ? 0.11 : 0.08,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    if (isOutdoor) {
      // 室外：每隔 480px 铺一条斜向体积光束（还原测试版沙漠机场质感）
      for (let x = 220; x < map.width; x += 480) {
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(3.8, map.height * S * 1.4), rayMat);
        beam.position.set(toX(x), toY(map.height * 0.45), -2.2);
        beam.rotation.z = -0.32;
        this.rayGroup.add(beam);
      }
    } else {
      // 室内：在顶部每隔 360px 挂一盏工矿灯 + 向下光锥
      const lampMat = new THREE.MeshBasicMaterial({ color: tod === 'day' ? 0xf8fafc : 0xfef08a });
      const hoodMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
      for (let x = 260; x < map.width - 150; x += 360) {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.4), hoodMat);
        hood.position.set(toX(x), toY(44), -1.2);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.25), lampMat);
        bulb.position.set(toX(x), toY(49), -1.2);

        const cone = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 6.5), rayMat);
        cone.position.set(toX(x), toY(49) - 3.25, -1.6);
        this.rayGroup.add(hood, bulb, cone);
      }
    }
  }

  syncVisibility() {
    this.rayGroup.visible = renderConfig.get('godRays');
  }
}