import { HalfFloatType, LinearMipmapLinearFilter, PerspectiveCamera, Vector3, WebGLRenderTarget } from 'three';

const WIDTH = 896; // pixels across the mirror

/**
 * Draws what the inside mirror of a car shows to an eye at one place, such as the driver's seat.
 * A flat mirror shows what the mirror image of that eye would see through its frame, so that is
 * where the picture is taken from. A car without such a mirror stays as it is.
 */
export function drawMirror(renderer, scene, car, eye) {
  let mesh = null;
  car.updateMatrixWorld(true);
  car.traverse((part) => {
    if (part.isMesh && part.material.userData.mirrorView) mesh = part;
  });
  if (!mesh) return;
  const { mirrorView, mirrorAt } = mesh.material.userData;
  const { position, normal } = mesh.geometry.attributes;
  const corners = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const middle = corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(corners.length);
  const facing = new Vector3().fromBufferAttribute(normal, 0).transformDirection(mesh.matrixWorld);
  const away = facing.dot(new Vector3().subVectors(eye, middle));
  if (away <= 0) return;

  const camera = new PerspectiveCamera();
  camera.position.copy(eye).addScaledVector(facing, -2 * away);
  camera.lookAt(new Vector3().copy(camera.position).add(facing));
  camera.updateMatrixWorld();
  const framed = corners.map((corner) => camera.worldToLocal(corner));
  const across = framed.map(({ x }) => x / away);
  const up = framed.map(({ y }) => y / away);
  const near = away + 0.004; // from just before the mirror, so without the mirror itself
  const [left, right, top, bottom] = [Math.min(...across), Math.max(...across), Math.max(...up), Math.min(...up)].map((side) => side * near);
  camera.projectionMatrix.makePerspective(left, right, top, bottom, near, 700);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  const picture = new WebGLRenderTarget(WIDTH, Math.round((WIDTH * (top - bottom)) / (right - left)), { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, samples: 4 });
  renderer.setRenderTarget(picture);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  mirrorView.value?.renderTarget.dispose();
  mirrorView.value = picture.texture;
  mirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}
