import {panorama} from './assets/frontlineArt.js';
import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { buildLightItem } from './assets/propLibrary.js';

import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { toX,toY } from './viewGeometry.js';
import { disposeVisualTree } from './disposeVisuals.js';
const S=visual.renderer.worldScale;
const shadow=visual.renderer.shadow;

export class LightingRig {
  constructor(scene) {
    this.scene = scene;
    this.rayGroup = new THREE.Group();
    this.localLightsGroup = new THREE.Group();
    this.skyGroup = new THREE.Group();
    this.scene.add(this.rayGroup, this.skyGroup, this.localLightsGroup);

    this.hemi = new THREE.HemisphereLight(0xfef3c7, 0x334155, 0.9);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 1.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(shadow.mapSize, shadow.mapSize);
    this.keyLight.shadow.camera.near = shadow.near;
    this.keyLight.shadow.camera.far = shadow.far;
    const d = shadow.span;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = shadow.bias;
    this.keyLight.shadow.camera.updateProjectionMatrix();

    this.keyTarget = new THREE.Object3D();
    this.keyLight.target = this.keyTarget;

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.45);
    this.rimLight.position.set(-15, 6, 12);

    this.scene.add(this.hemi, this.keyLight, this.keyTarget, this.rimLight);
    this.sunOffset = new THREE.Vector3(...shadow.sunOffset);
    const forward=this.sunOffset.clone().normalize();
    this.shadowRight=new THREE.Vector3().crossVectors(this.keyLight.up,forward).normalize();
    this.shadowUp=new THREE.Vector3().crossVectors(forward,this.shadowRight);
  }

  resolveTimeOfDay(map) {
    const override = renderConfig.get('lightingPreset');
    if (override === 'day' || override === 'night') return override;
    if (map?.timeOfDay === 'day' || map?.timeOfDay === 'night') return map.timeOfDay;
    return map?.theme === 'indoor' ? 'night' : 'day';
  }

  updateCameraFollow(camX, camY) {
    this.keyTarget.position.set(camX, camY, 0);
    // 在光源的两个正交基上对齐阴影纹素，平移镜头时避免投影在纹素之间来回滑动。
    const target=this.keyTarget.position;
    const step=2*shadow.span/this.keyLight.shadow.mapSize.x;
    for(const axis of [this.shadowRight,this.shadowUp]){
      const value=target.dot(axis);
      target.addScaledVector(axis,Math.round(value/step)*step-value);
    }
    this.keyLight.position.copy(target).add(this.sunOffset);
  }

  clearMap(){
    for(const group of [this.rayGroup,this.skyGroup,this.localLightsGroup]){
      disposeVisualTree(group);group.clear();
    }
  }
  apply(map) {
    const tod = this.resolveTimeOfDay(map);
    const isNight = tod === 'night';
    const isOutdoor = map?.theme === 'outdoor';

    this.clearMap();
    this.keyLight.castShadow = !!renderConfig.get('shadowsEnabled');
    const preset = visual.lighting[tod];
    const p = preset[isOutdoor?'outdoor':'indoor'];
    const scale = renderConfig.get('lightingIntensityScale');
    this.scene.background = new THREE.Color(p.background);
    this.hemi.color.setHex(p.sky);
    this.hemi.groundColor.setHex(p.ground);
    this.hemi.intensity = p.hemi*scale;
    this.keyLight.color.setHex(p.keyColor);
    this.keyLight.intensity = p.key*scale;
    this.rimLight.color.setHex(preset.rimColor);
    this.rimLight.intensity = preset.rim*scale;

    this._buildAtmosphere(map, isNight, isOutdoor);
    this._buildMapLights(map, isNight);
  }

  // 严格按 map.lights 数据渲染（与地图编辑器 100% 同步，不再隐式生成）
  _buildMapLights(map, isNight) {
    if (!map || !Array.isArray(map.lights)) return;
    const enablePL = !!renderConfig.get('pointLightsEnabled');

    for (const lt of map.lights) {
      const node = buildLightItem(lt.type, isNight, enablePL, renderConfig.get('lightingIntensityScale'));
      node.position.set(toX(lt.x), toY(lt.y), -0.9);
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
      const background=map.backdrop?panorama(map,isNight):skyCvs;
      const texture=new THREE.CanvasTexture(background);
      if(map.backdrop)texture.colorSpace=THREE.SRGBColorSpace;
      const skyPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(map.width*S*(map.backdrop?1:1.4),map.height*S*(map.backdrop?1:2.2)),
        new THREE.MeshBasicMaterial({ map: texture, depthWrite: false })
      );
      skyPlane.position.set(toX(map.width / 2), toY(map.height / 2), -12);
      this.skyGroup.add(skyPlane);

      const rayMat = new THREE.MeshBasicMaterial({
        color: !isNight ? 0xfffbeb : 0x93c5fd,
        transparent: true,
        opacity: visual.lighting[isNight?'night':'day'].outdoorRayOpacity,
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
      // 室内光锥也严格跟随 map.lights 里的灯具位置
      const rayMat = new THREE.MeshBasicMaterial({
        color: !isNight ? 0xe0f2fe : 0xfde68a,
        transparent: true,
        opacity: visual.lighting[isNight?'night':'day'].indoorRayOpacity,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      for (const lt of (map.lights || [])) {
        if (lt.type === 'light_moon_fill') continue;
        const cone = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 7.0), rayMat);
        cone.position.set(toX(lt.x), toY(lt.y) - 3.5, -1.5);
        this.rayGroup.add(cone);
      }
    }
  }

  syncVisibility() {
    this.rayGroup.visible = !!renderConfig.get('godRays');
  }
}