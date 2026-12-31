import React, { useEffect, useRef } from 'react';
import { HudSnapshot } from '../types/game';
import { perfBegin, perfEnd, perfOn } from '../game/perf';
import { BRIDGE_MAP_RECTS, ISLAND_BOUNDS, MAINLAND_SHORE_X, ROAD_CENTERS, WORLD_LIMIT_Z, WORLD_MAX_X, WORLD_MIN_X } from '../game/city';

interface MinimapCanvasProps {
  hud: HudSnapshot;
  size?: number;
  range?: number;
  fullMap?: boolean;
}

export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({
  hud,
  size = 148,
  range = 92,
  fullMap = false,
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

    // Expanded 7x7 City Road Grid
    ctx.fillStyle = '#475569';
    ROAD_CENTERS.forEach((rc) => {
      const pH = toScreen(-174, rc - 6);
      ctx.fillRect(pH.x, pH.y, 348 * scale, 12 * scale);
      const pV = toScreen(rc - 6, -174);
      ctx.fillRect(pV.x, pV.y, 12 * scale, 348 * scale);
    });

    // Palm Island Road Network
    const islRoadV = toScreen(258, -117);
    ctx.fillRect(islRoadV.x, islRoadV.y, 12 * scale, 234 * scale);
    [-56, 56].forEach((bz) => {
      const islLink = toScreen(246, bz - 6);
      ctx.fillRect(islLink.x, islLink.y, 46 * scale, 12 * scale);
    });

    // Bridges & Elevated City Overpasses
    BRIDGE_MAP_RECTS.forEach((br) => {
      const tl = toScreen(br.x - br.w / 2, br.z - br.d / 2);
      ctx.fillStyle = br.kind === 'suspension' ? '#d97706' : '#0ea5e9';
      ctx.fillRect(tl.x, tl.y, br.w * scale, br.d * scale);
      ctx.strokeStyle = br.kind === 'suspension' ? '#fef08a' : '#bae6fd';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(tl.x, tl.y, br.w * scale, br.d * scale);
    });

    hud.buildingsForMap.forEach((b) => {
      const tl = toScreen(b.x - b.w / 2, b.z - b.d / 2);
      ctx.fillStyle = b.isHouse ? '#785a40' : '#0f172a';
      ctx.fillRect(tl.x, tl.y, b.w * scale, b.d * scale);
    });

    hud.blips.forEach((blip) => {
      const p = toScreen(blip.x, blip.z);
      if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10) return;

      if (blip.type === 'heli') {
        const s = fullMap ? 7 : 5.6;
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y - s);
        ctx.lineTo(p.x + s, p.y + s);
        ctx.moveTo(p.x + s, p.y - s);
        ctx.lineTo(p.x - s, p.y + s);
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(p.x, p.y, fullMap ? 3.5 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      if (blip.type === 'house') {
        const s = fullMap ? 8.5 : 6.4;
        ctx.fillStyle = '#14b8a6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 0.75);
        ctx.lineTo(p.x + s * 0.65, p.y - s * 0.05);
        ctx.lineTo(p.x + s * 0.45, p.y - s * 0.05);
        ctx.lineTo(p.x + s * 0.45, p.y + s * 0.6);
        ctx.lineTo(p.x - s * 0.45, p.y + s * 0.6);
        ctx.lineTo(p.x - s * 0.45, p.y - s * 0.05);
        ctx.lineTo(p.x - s * 0.65, p.y - s * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        return;
      }

      if (blip.type === 'shop') {
        const s = fullMap ? 7 : 5.4;
        ctx.fillStyle = '#a855f7';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        return;
      }

      if (blip.type === 'policeStation') {
        const s = fullMap ? 9.5 : 7.4;
        ctx.fillStyle = '#1d4ed8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(p.x - s * 0.36, p.y - s * 0.34, s * 0.36, s * 0.22);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(p.x, p.y - s * 0.34, s * 0.36, s * 0.22);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(p.x - s * 0.16, p.y + s * 0.02, s * 0.32, s * 0.28);
        return;
      }

      if (blip.type === 'hospital') {
        const s = fullMap ? 9.5 : 7.4;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.3;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(p.x - s * 0.12, p.y - s * 0.34, s * 0.24, s * 0.68);
        ctx.fillRect(p.x - s * 0.34, p.y - s * 0.12, s * 0.68, s * 0.24);
        return;
      }

      if (blip.type === 'tank') {
        const s = fullMap ? 8.5 : 6.6;
        ctx.fillStyle = '#84cc16';
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.fillStyle = '#bef264';
        ctx.fillRect(p.x - 1, p.y - s * 0.72, 2, s * 0.52);
        return;
      }

      if (blip.type === 'food') {
        const s = fullMap ? 6.5 : 5;
        ctx.fillStyle = '#22c55e';
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 1;
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
        return;
      }

      ctx.beginPath();
      if (blip.type === 'story') {
        const r = fullMap ? 6.2 : 4.8;
        ctx.fillStyle = '#ec4899';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      } else if (blip.type === 'coop') {
        const r = fullMap ? 6.2 : 4.8;
        ctx.fillStyle = '#14b8a6';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      } else if (blip.type === 'buddy') {
        const r = fullMap ? 5.6 : 4.4;
        ctx.fillStyle = '#06b6d4';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      } else if (blip.type === 'police') {
        ctx.fillStyle = '#ef4444';
        ctx.arc(p.x, p.y, fullMap ? 4.5 : 3.6, 0, Math.PI * 2);
      } else if (blip.type === 'hostile') {
        ctx.fillStyle = '#fb7185';
        ctx.arc(p.x, p.y, fullMap ? 3.5 : 2.8, 0, Math.PI * 2);
      } else if (blip.type === 'mission' || blip.type === 'target') {
        ctx.fillStyle = blip.type === 'target' ? '#38bdf8' : '#f59e0b';
        ctx.arc(p.x, p.y, fullMap ? 5.8 : 4.4, 0, Math.PI * 2);
      } else if (blip.type === 'pickup') {
        ctx.fillStyle = '#4ade80';
        ctx.arc(p.x, p.y, fullMap ? 3.2 : 2.5, 0, Math.PI * 2);
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.arc(p.x, p.y, fullMap ? 2.4 : 2.0, 0, Math.PI * 2);
      }
      ctx.fill();
    });

    const playerPos = toScreen(hud.playerX, hud.playerZ);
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
