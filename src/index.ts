import * as xb from 'xrblocks';
import {XRRoomsApp} from './XRRoomsApp';

function start() {
  const options = new xb.Options();
  options.setAppTitle('XR Rooms');
  options.setAppDescription(
    'Scan your real-world rooms, place interactive virtual objects onto digital furniture, control them with hand gestures, and customize together with friends.'
  );

  // Room scanning: depth sensing, plane detection, and mesh detection
  options.enableDepth();
  options.enablePlaneDetection();
  options.world.enableMeshDetection();

  // Reticles & targeting projected onto scanned IRL geometry
  options.enableReticles();
  options.reticles.projectOnDepthMesh = true;
  options.reticles.hoverRing = true;

  // Hand tracking & gesture recognition (tap/pinch, open palm, thumbs-up, fist)
  options.enableHands();
  options.hands.visualization = true;
  options.enableGestures();
  options.gestures.setGestureEnabled('pinch', true);
  options.gestures.setGestureEnabled('point', true);
  options.gestures.setGestureEnabled('spread', true);
  options.gestures.setGestureEnabled('thumbs-up', true);
  options.gestures.setGestureEnabled('fist', true);

  xb.add(new XRRoomsApp());
  void xb.init(options);
}

document.addEventListener('DOMContentLoaded', start);
