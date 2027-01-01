import React, { useEffect, useRef } from 'react';
import { HudSnapshot } from '../types/game';
import { perfBegin, perfEnd, perfOn } from '../game/perf';
import { BRIDGE_MAP_RECTS, ISLAND_BOUNDS, MAINLAND_SHORE_X, ROAD_CENTERS, WORLD_LIMIT_Z, WORLD_MAX_X, WORLD_MIN_X } from '../game/city';

interface MinimapCanvasProps {
  hud: HudSnapshot;
  size?: number;
  range?: number;
  fullMap?: boolean;
  /**
   * Draw the map as a map: places, not traffic. The pause map asks for it in
   * both views - a car that will have moved by the time the menu closes is not
   * a landmark.
   */
  declutter?: boolean;
}

export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({
  hud,
  size = 148,
  range = 92,
  fullMap = false,
  declutter = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (perfOn) perfBegin('minimap');

    const w = size;
    const h = size;
    ctx.clearRect(0, 0, w, h);

    // Ocean Backdrop
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, w, h);

    // The pause map is the whole world, not a 520 m window: it is the only
    // place in the game that shows the player where the city ends. The HUD map
    // is the usual short range around the player.
    const worldW = WORLD_MAX_X - WORLD_MIN_X;
    const worldD = WORLD_LIMIT_Z * 2;
    const scale = fullMap ? w / Math.max(worldW, worldD) : w / (range * 2);
    const cx = w / 2;
    const cy = h / 2;

    const toScreen = (wx: number, wz: number) => {
      const refX = fullMap ? (WORLD_MIN_X + WORLD_MAX_X) / 2 : hud.playerX;
      const refZ = fullMap ? 0 : hud.playerZ;
      return {
        x: cx + (wx - refX) * scale,
        y: cy + (wz - refZ) * scale,
      };
    };

    // Mainland City Ground
    const landTL = toScreen(WORLD_MIN_X, -WORLD_LIMIT_Z);
    const landBR = toScreen(MAINLAND_SHORE_X - 4, WORLD_LIMIT_Z);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(landTL.x, landTL.y, landBR.x - landTL.x, landBR.y - landTL.y);

    // Mainland Beach Strip
    const sandTL = toScreen(174, -WORLD_LIMIT_Z);
    const sandBR = toScreen(MAINLAND_SHORE_X, WORLD_LIMIT_Z);
    ctx.fillStyle = '#a18054';
    ctx.fillRect(sandTL.x, sandTL.y, sandBR.x - sandTL.x, sandBR.y - sandTL.y);

    // Palm Island ("جزيرة النخيل")
    const islSandTL = toScreen(ISLAND_BOUNDS.minX, ISLAND_BOUNDS.minZ);
    const islSandBR = toScreen(ISLAND_BOUNDS.maxX, ISLAND_BOUNDS.maxZ);
    ctx.fillStyle = '#a18054';
    ctx.fillRect(islSandTL.x, islSandTL.y, islSandBR.x - islSandTL.x, islSandBR.y - islSandTL.y);

    const islGrassTL = toScreen(ISLAND_BOUNDS.minX + 4, ISLAND_BOUNDS.minZ + 10);
    const islGrassBR = toScreen(ISLAND_BOUNDS.maxX - 4, ISLAND_BOUNDS.maxZ - 10);
    ctx.fillStyle = '#1f4d32';
    ctx.fillRect(islGrassTL.x, islGrassTL.y, islGrassBR.x - islGrassTL.x, islGrassBR.y - islGrassTL.y);

    // Liberty Fountain Park
    const parkTL = toScreen(-48, -48);
    ctx.fillStyle = '#1f4d32';
    ctx.fillRect(parkTL.x, parkTL.y, 40 * scale, 40 * scale);

    // Bridges & Elevated City Overpasses
    BRIDGE_MAP_RECTS.forEach((br) => {
      const tl = toScreen(br.x - br.w / 2, br.z - br.d / 2);
      ctx.fillStyle = br.kind === 'suspension' ? '#d97706' : '#0ea5e9';
      ctx.fillRect(tl.x, tl.y, br.w * scale, br.d * scale);
      ctx.strokeStyle = br.kind === 'suspension' ? '#fef08a' : '#bae6fd';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(tl.x, tl.y, br.w * scale, br.d * scale);
    });

    // The city's shape, not its furniture. At the pause map's scale a 10 m
    // building is six pixels, and painting every one of them a different brown
    // is what turned the map into a wall of blocks: one tone for the blocks,
    // one for the safehouses, and anything too small to read is left out.
    hud.buildingsForMap.forEach((b) => {
      const wpx = b.w * scale;
      const dpx = b.d * scale;
      if (fullMap && Math.max(wpx, dpx) < 5) return;
      const tl = toScreen(b.x - b.w / 2, b.z - b.d / 2);
      ctx.fillStyle = b.isHouse ? '#0f766e' : fullMap ? '#111827' : '#0f172a';
      ctx.fillRect(tl.x, tl.y, wpx, dpx);
    });

    // On the world map the street traffic is noise: forty dots for cars that
    // will be somewhere else by the time he closes the menu. What a map is for
    // is where things are, so the map keeps places and drops the traffic.
    // People and cars are not landmarks: twenty of them on one street are one
    // crowd, not twenty dots. They are grouped into a count, and the group is
    // red when there is someone in it who matters (police, gang).
    const moving = new Set(['vehicle', 'police', 'hostile', 'tank', 'heli', 'buddy', 'pickup']);
    const clusters: Array<{ x: number; y: number; count: number; danger: boolean }> = [];
    const clusterRadius = fullMap ? 9 : 11;

    const drawBlip = (blip: (typeof hud.blips)[number]) => {
      const p = toScreen(blip.x, blip.z);
      if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) return;

      // The mission the game is asking for: a gold ring with a diamond in it,
      // drawn larger than anything else and always on top of the rest.
      if (blip.type === 'next') {
        const r = fullMap ? 9 : 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        const d = fullMap ? 3.4 : 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - d);
        ctx.lineTo(p.x + d, p.y);
        ctx.lineTo(p.x, p.y + d);
        ctx.lineTo(p.x - d, p.y);
        ctx.closePath();
        ctx.fill();
        return;
      }

      if (blip.type === 'house') {
        const s2 = fullMap ? 7.5 : 6.4;
        ctx.fillStyle = '#14b8a6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s2 * 0.75);
        ctx.lineTo(p.x + s2 * 0.65, p.y - s2 * 0.05);
        ctx.lineTo(p.x + s2 * 0.45, p.y - s2 * 0.05);
        ctx.lineTo(p.x + s2 * 0.45, p.y + s2 * 0.6);
        ctx.lineTo(p.x - s2 * 0.45, p.y + s2 * 0.6);
        ctx.lineTo(p.x - s2 * 0.45, p.y - s2 * 0.05);
        ctx.lineTo(p.x - s2 * 0.65, p.y - s2 * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        return;
      }

      if (blip.type === 'shop') {
        const s2 = fullMap ? 6.5 : 5.4;
        ctx.fillStyle = '#a855f7';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.fillRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.strokeRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        return;
      }

      if (blip.type === 'policeStation') {
        const s2 = fullMap ? 8.5 : 7.4;
        ctx.fillStyle = '#1d4ed8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.strokeRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(p.x - s2 * 0.36, p.y - s2 * 0.34, s2 * 0.36, s2 * 0.22);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(p.x, p.y - s2 * 0.34, s2 * 0.36, s2 * 0.22);
        return;
      }

      if (blip.type === 'hospital') {
        const s2 = fullMap ? 8.5 : 7.4;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.strokeRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(p.x - s2 * 0.12, p.y - s2 * 0.34, s2 * 0.24, s2 * 0.68);
        ctx.fillRect(p.x - s2 * 0.34, p.y - s2 * 0.12, s2 * 0.68, s2 * 0.24);
        return;
      }

      if (blip.type === 'food') {
        const s2 = fullMap ? 6 : 5;
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 1;
        ctx.fillRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        ctx.strokeRect(p.x - s2 / 2, p.y - s2 / 2, s2, s2);
        return;
      }

      // Missions: a diamond for a job, a circle for the story, a circle for a
      // co-op run. Three shapes, not three shades of the same dot.
      if (blip.type === 'story' || blip.type === 'coop') {
        const r = fullMap ? 5 : 4.6;
        ctx.fillStyle = blip.type === 'story' ? '#ec4899' : '#14b8a6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      }
      if (blip.type === 'mission' || blip.type === 'target') {
        const d = fullMap ? 4.4 : 4;
        ctx.fillStyle = blip.type === 'target' ? '#38bdf8' : '#f59e0b';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - d);
        ctx.lineTo(p.x + d, p.y);
        ctx.lineTo(p.x, p.y + d);
        ctx.lineTo(p.x - d, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        return;
      }

      // Anything else is a small neutral dot.
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(p.x, p.y, fullMap ? 2 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    };

    hud.blips.forEach((blip) => {
      if (blip.type === 'next') return; // drawn last, over everything
      if (!moving.has(blip.type)) {
        drawBlip(blip);
        return;
      }
      const p = toScreen(blip.x, blip.z);
      if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) return;
      const found = clusters.find((c) => Math.hypot(c.x - p.x, c.y - p.y) <= clusterRadius);
      const danger = blip.type === 'police' || blip.type === 'hostile';
      if (found) {
        found.x = (found.x * found.count + p.x) / (found.count + 1);
        found.y = (found.y * found.count + p.y) / (found.count + 1);
        found.count += 1;
        found.danger = found.danger || danger;
      } else {
        clusters.push({ x: p.x, y: p.y, count: 1, danger });
      }
    });

    // One marker per crowd, with its count in it.
    clusters.forEach((c) => {
      const r = Math.min(fullMap ? 8 : 7, 3 + Math.sqrt(c.count) * 1.6);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = c.danger ? '#dc2626' : '#94a3b8';
      ctx.fill();
      ctx.strokeStyle = 'rgba(9, 9, 11, 0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (c.count > 1) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${fullMap ? 7 : 7.5}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(c.count), c.x, c.y + 0.5);
      }
    });

    // The next mission is drawn last of all: it has to be findable.
    const nextBlip = hud.blips.find((b) => b.type === 'next');
    if (nextBlip) drawBlip(nextBlip);

    const playerPos = toScreen(hud.playerX, hud.playerZ);
    // His own position, ringed: on the world map the arrow is 12 px in a 300 px
    // square, and "where am I" is the first question a map has to answer.
    if (fullMap) {
      ctx.beginPath();
      ctx.arc(playerPos.x, playerPos.y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(playerPos.x, playerPos.y);
    ctx.rotate(-hud.playerYaw + Math.PI);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    if (perfOn) perfEnd('minimap');
  }, [hud, size, range, fullMap]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className="block rounded-lg border-2 border-neutral-800 bg-neutral-950 shadow-lg"
    />
  );
};
