import { useEffect, useRef } from 'react';
import * as THREE from 'three';

interface ThreeHeroBackgroundProps { clarity?: number }

/** A procedural bio-cell: membrane, nucleus, molecular hoops and a deliberately
 * oversized dust field. It is decorative, but the clarity value makes the
 * hero comparison feel physically connected to the translation. */
export default function ThreeHeroBackground({ clarity = 50 }: ThreeHeroBackgroundProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const clarityRef = useRef(clarity);
  clarityRef.current = clarity;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { return; }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, .1, 100);
    camera.position.z = 9;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const cell = new THREE.Group();
    cell.position.set(2.8, .25, 0);
    scene.add(cell);
    const membraneGeometry = new THREE.IcosahedronGeometry(2.55, 3);
    const basePositions = membraneGeometry.attributes.position.array.slice() as Float32Array;
    const membraneMaterial = new THREE.MeshBasicMaterial({ color: 0x00b67a, wireframe: true, transparent: true, opacity: .42 });
    const membrane = new THREE.Mesh(membraneGeometry, membraneMaterial);
    cell.add(membrane);
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.18, 2), new THREE.MeshBasicMaterial({ color: 0x2de09e, transparent: true, opacity: .07 }));
    cell.add(shell);
    const nucleus = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 2), new THREE.MeshBasicMaterial({ color: 0x00d98c, transparent: true, opacity: .35, wireframe: true }));
    cell.add(nucleus);
    const nucleusCore = new THREE.Mesh(new THREE.SphereGeometry(.57, 20, 20), new THREE.MeshBasicMaterial({ color: 0x9bffd2, transparent: true, opacity: .78 }));
    cell.add(nucleusCore);

    const rings: THREE.Mesh[] = [];
    [2.9, 3.2, 3.45].forEach((radius, index) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, .012, 6, 96), new THREE.MeshBasicMaterial({ color: index === 1 ? 0xffe600 : 0x00b67a, transparent: true, opacity: .42 }));
      ring.rotation.set(index * .8, index * .55, index * .35);
      cell.add(ring); rings.push(ring);
    });
    const particleCount = 320;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      const r = 3 + Math.random() * 5.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r * .72;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMaterial = new THREE.PointsMaterial({ color: 0x00b67a, size: .045, transparent: true, opacity: .55, sizeAttenuation: true });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    particles.position.copy(cell.position); scene.add(particles);
    let mouseX = 0; let mouseY = 0;
    const onPointerMove = (event: PointerEvent) => { const rect = mount.getBoundingClientRect(); mouseX = ((event.clientX - rect.left) / rect.width - .5) * 2; mouseY = ((event.clientY - rect.top) / rect.height - .5) * 2; };
    mount.addEventListener('pointermove', onPointerMove);
    const timer = new THREE.Timer(); let raf = 0;
    const animate = (timestamp?: number) => {
      timer.update(timestamp);
      const t = timer.getElapsed(); const calm = clarityRef.current / 100;
      const verts = membraneGeometry.attributes.position.array as Float32Array;
      for (let i = 0; i < verts.length; i += 3) {
        const x = basePositions[i]; const y = basePositions[i + 1]; const z = basePositions[i + 2];
        const wave = Math.sin(t * 1.5 + x * 1.4 + y * .7) * (.09 * (1 - calm) + .025 * calm);
        const scale = 1 + wave / 2.55;
        verts[i] = x * scale; verts[i + 1] = y * scale; verts[i + 2] = z * scale;
      }
      membraneGeometry.attributes.position.needsUpdate = true;
      membraneMaterial.opacity = .22 + calm * .38; shell.material.opacity = .04 + calm * .13;
      cell.rotation.x = t * .08 + mouseY * .08; cell.rotation.y = t * (.13 + calm * .1) + mouseX * .1;
      nucleus.rotation.y = -t * .18; nucleusCore.scale.setScalar(1 + Math.sin(t * 2) * .06);
      rings.forEach((ring, i) => { ring.rotation.x += .0015 * (i + 1); ring.rotation.z -= .001 * (i + 1); });
      particles.rotation.y = t * .012; camera.position.x += (mouseX * .45 - camera.position.x) * .025; camera.position.y += (-mouseY * .28 - camera.position.y) * .025; camera.lookAt(1, 0, 0);
      renderer.render(scene, camera); raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    const onResize = () => { camera.aspect = mount.clientWidth / mount.clientHeight; camera.updateProjectionMatrix(); renderer.setSize(mount.clientWidth, mount.clientHeight); };
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); mount.removeEventListener('pointermove', onPointerMove); membraneGeometry.dispose(); membraneMaterial.dispose(); shell.geometry.dispose(); (shell.material as THREE.Material).dispose(); nucleus.geometry.dispose(); (nucleus.material as THREE.Material).dispose(); nucleusCore.geometry.dispose(); (nucleusCore.material as THREE.Material).dispose(); rings.forEach(r => { r.geometry.dispose(); (r.material as THREE.Material).dispose(); }); particleGeometry.dispose(); particleMaterial.dispose(); renderer.dispose(); if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement); };
  }, []);
  return <div ref={mountRef} className="l3d-canvas" aria-hidden="true" />;
}