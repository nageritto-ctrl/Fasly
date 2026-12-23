import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadSpectators(scene, cheerSound) {
  const gltf = await new GLTFLoader().loadAsync('map/spectators.glb');
  scene.add(gltf.scene); // те же координаты, что на трассе
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const clip = n => mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, n));
  const idle = clip('idle'), jump = clip('jump');
  idle.play();
  let left = 0;
  return {
    // вызывать, когда любая машина пересекла финиш
    celebrate(seconds = 7) {
      if (left <= 0) {
        idle.fadeOut(0.2);
        jump.reset().fadeIn(0.2).play();
      }
      left = seconds;
      if (cheerSound) { if (cheerSound.isPlaying) cheerSound.stop(); cheerSound.play(); }
    },
    // вызывать каждый кадр
    update(dt) {
      mixer.update(dt);
      if (left > 0 && (left -= dt) <= 0) {
        jump.fadeOut(0.4);
        idle.reset().fadeIn(0.4).play();
      }
    }
  };
}
