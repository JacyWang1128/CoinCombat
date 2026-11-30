/**
 * Original Anime Chibi Character Renderer
 * 1) High-craft SVG Portraits with 5 live expressions (normal, happy, cast, danger, dizzy)
 * 2) Animated Canvas Chibi Sprites standing under the 7-column playfield
 */

window.PMB = window.PMB || {};

PMB.Characters = {
  getById(id) {
    return PMB.CHARACTERS.find(c => c.id === id) || PMB.CHARACTERS[0];
  },

  /**
   * Generates an adorable, crisp, 100% original anime chibi SVG portrait
   * @param {Object} ch - character definition from PMB.CHARACTERS
   * @param {'normal'|'happy'|'cast'|'danger'|'dizzy'} expr
   */
  renderPortraitSVG(ch, expr = 'normal') {
    const skin = '#ffe4d0';
    const skinShade = '#f6c8aa';
    const blush = '#ff8da1';

    // Hair Back Layer per character
    let hairBack = '';
    let hairFront = '';
    let accessorySVG = '';

    if (ch.id === 'mikan') {
      // Twin-tails + cat-ear hairpins + shrine ribbon
      hairBack = `
        <ellipse cx="22" cy="70" rx="14" ry="22" fill="${ch.hairShade}" transform="rotate(14 22 70)"/>
        <ellipse cx="98" cy="70" rx="14" ry="22" fill="${ch.hairShade}" transform="rotate(-14 98 70)"/>
        <ellipse cx="24" cy="68" rx="11" ry="18" fill="${ch.hairMain}" transform="rotate(14 24 68)"/>
        <ellipse cx="96" cy="68" rx="11" ry="18" fill="${ch.hairMain}" transform="rotate(-14 96 68)"/>
        <circle cx="60" cy="54" r="36" fill="${ch.hairMain}"/>
      `;
      hairFront = `
        <path d="M25,52 Q30,22 60,22 Q90,22 95,52 Q84,38 74,48 Q66,34 58,49 Q48,34 40,48 Q33,38 25,52 Z" fill="${ch.hairMain}"/>
        <path d="M35,34 Q60,26 85,34" fill="none" stroke="#ffd8b5" stroke-width="3.5" stroke-linecap="round" opacity="0.65"/>
      `;
      accessorySVG = `
        <!-- Cute Cat Ear Hairpins -->
        <polygon points="27,36 33,16 45,30" fill="${ch.outfitSub}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="31,32 34,21 41,29" fill="#ffd1dc"/>
        <polygon points="93,36 87,16 75,30" fill="${ch.outfitSub}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="89,32 86,21 79,29" fill="#ffd1dc"/>
        <!-- Golden Lucky Bell -->
        <circle cx="60" cy="100" r="6.5" fill="#fbbf24" stroke="#b45309" stroke-width="1.8"/>
        <line x1="55" y1="101" x2="65" y2="101" stroke="#b45309" stroke-width="1.5"/>
        <circle cx="60" cy="103" r="1.5" fill="#92400e"/>
      `;
    } else if (ch.id === 'lilu') {
      // Long wavy lavender hair + starry witch hat
      hairBack = `
        <path d="M22,52 Q16,96 34,106 L86,106 Q104,96 98,52 Z" fill="${ch.hairShade}"/>
        <circle cx="60" cy="56" r="36" fill="${ch.hairMain}"/>
      `;
      hairFront = `
        <path d="M25,56 Q30,25 60,25 Q90,25 95,56 Q85,43 76,51 Q65,36 56,50 Q45,36 36,51 Z" fill="${ch.hairMain}"/>
        <path d="M36,37 Q60,31 84,37" fill="none" stroke="#ede9fe" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      `;
      accessorySVG = `
        <!-- Mini Starry Witch Hat -->
        <ellipse cx="60" cy="30" rx="38" ry="8.5" fill="#312e81" stroke="#facc15" stroke-width="2"/>
        <path d="M37,29 Q54,0 82,12 Q74,20 79,29 Z" fill="#4338ca" stroke="#1e1b4b" stroke-width="2"/>
        <path d="M39,27 Q60,23 78,27" fill="none" stroke="#facc15" stroke-width="3.5"/>
        <polygon points="60,12 62,17 67,17 63,20 64,25 60,22 56,25 57,20 53,17 58,17" fill="#fde047"/>
      `;
    } else if (ch.id === 'sota') {
      // Spiky sky-blue hair + sporty goggles
      hairBack = `
        <circle cx="60" cy="56" r="35" fill="${ch.hairShade}"/>
        <polygon points="22,48 14,34 32,36" fill="${ch.hairMain}"/>
        <polygon points="98,48 106,34 88,36" fill="${ch.hairMain}"/>
        <polygon points="56,22 64,8 70,24" fill="${ch.hairMain}"/>
      `;
      hairFront = `
        <path d="M25,55 Q28,22 60,22 Q92,22 95,55 L86,43 L77,52 L67,37 L57,51 L46,37 L35,51 Z" fill="${ch.hairMain}"/>
      `;
      accessorySVG = `
        <!-- Sporty Forehead Goggles -->
        <rect x="30" y="25" width="60" height="14" rx="7" fill="#0f172a"/>
        <rect x="34" y="27" width="22" height="10" rx="5" fill="#fde047" stroke="#f59e0b" stroke-width="1.8"/>
        <rect x="64" y="27" width="22" height="10" rx="5" fill="#fde047" stroke="#f59e0b" stroke-width="1.8"/>
        <line x1="38" y1="30" x2="45" y2="30" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
        <line x1="68" y1="30" x2="75" y2="30" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
      `;
    } else {
      // Luna: twin buns + pastel baker beret
      hairBack = `
        <circle cx="24" cy="48" r="15" fill="${ch.hairShade}"/>
        <circle cx="96" cy="48" r="15" fill="${ch.hairShade}"/>
        <circle cx="25" cy="47" r="12" fill="${ch.hairMain}"/>
        <circle cx="95" cy="47" r="12" fill="${ch.hairMain}"/>
        <circle cx="60" cy="56" r="35" fill="${ch.hairMain}"/>
      `;
      hairFront = `
        <path d="M26,56 Q30,24 60,24 Q90,24 94,56 Q84,42 74,50 Q62,36 52,50 Q42,40 26,56 Z" fill="${ch.hairMain}"/>
        <path d="M38,36 Q60,29 82,36" fill="none" stroke="#fff0f6" stroke-width="3.5" stroke-linecap="round" opacity="0.75"/>
      `;
      accessorySVG = `
        <!-- Cute Cream Baker Beret -->
        <path d="M28,33 Q34,11 62,13 Q88,15 92,33 Q60,27 28,33 Z" fill="#fffbeb" stroke="#f472b6" stroke-width="2.2"/>
        <circle cx="61" cy="12" r="4" fill="#f472b6"/>
        <path d="M77,26 C79,22 84,22 84,26 C84,29 77,33 77,33 C77,33 70,29 70,26 C70,22 75,22 77,26 Z" fill="#fb7185"/>
      `;
    }

    // Dynamic Eyes & Mouth by expression
    let eyesSVG = '';
    let mouthSVG = '';
    let fxSVG = '';

    if (expr === 'happy') {
      eyesSVG = `
        <path d="M38,65 Q45,56 52,65" fill="none" stroke="#3b1f2b" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M68,65 Q75,56 82,65" fill="none" stroke="#3b1f2b" stroke-width="3.4" stroke-linecap="round"/>
      `;
      mouthSVG = `<path d="M52,77 Q60,88 68,77 Z" fill="#ff6b8b" stroke="#3b1f2b" stroke-width="2" stroke-linejoin="round"/>`;
      fxSVG = `<text x="92" y="45" font-size="16" fill="#f59e0b">✦</text><text x="16" y="46" font-size="14" fill="#f472b6">♪</text>`;
    } else if (expr === 'cast') {
      eyesSVG = `
        <ellipse cx="45" cy="64" rx="7.2" ry="8.2" fill="${ch.eyeColor}"/>
        <ellipse cx="75" cy="64" rx="7.2" ry="8.2" fill="${ch.eyeColor}"/>
        <circle cx="43" cy="61" r="3" fill="#fff"/>
        <circle cx="73" cy="61" r="3" fill="#fff"/>
        <circle cx="47" cy="67" r="1.5" fill="#fef08a"/>
        <circle cx="77" cy="67" r="1.5" fill="#fef08a"/>
        <path d="M36,53 L52,57" stroke="#3b1f2b" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M84,53 L68,57" stroke="#3b1f2b" stroke-width="2.6" stroke-linecap="round"/>
      `;
      mouthSVG = `<ellipse cx="60" cy="79" rx="5.5" ry="6.5" fill="#ff6b8b" stroke="#3b1f2b" stroke-width="2"/>`;
      fxSVG = `<text x="90" y="50" font-size="17" fill="#facc15">★</text><text x="14" y="54" font-size="15" fill="#facc15">★</text>`;
    } else if (expr === 'danger') {
      eyesSVG = `
        <circle cx="45" cy="64" r="7.5" fill="#fff" stroke="#3b1f2b" stroke-width="2.2"/>
        <circle cx="75" cy="64" r="7.5" fill="#fff" stroke="#3b1f2b" stroke-width="2.2"/>
        <circle cx="45" cy="65" r="2.8" fill="#3b1f2b"/>
        <circle cx="75" cy="65" r="2.8" fill="#3b1f2b"/>
        <path d="M36,55 Q44,51 51,55" fill="none" stroke="#3b1f2b" stroke-width="2.2"/>
        <path d="M69,55 Q76,51 84,55" fill="none" stroke="#3b1f2b" stroke-width="2.2"/>
      `;
      mouthSVG = `<path d="M51,81 Q55,75 60,81 Q65,75 69,81" fill="none" stroke="#3b1f2b" stroke-width="2.5" stroke-linecap="round"/>`;
      fxSVG = `<path d="M90,46 Q96,55 90,60 Q84,55 90,46 Z" fill="#38bdf8" stroke="#0284c7" stroke-width="1.4"/>`;
    } else if (expr === 'dizzy') {
      eyesSVG = `
        <path d="M39,59 L51,69 M51,59 L39,69" stroke="#3b1f2b" stroke-width="3" stroke-linecap="round"/>
        <path d="M69,59 L81,69 M81,59 L69,69" stroke="#3b1f2b" stroke-width="3" stroke-linecap="round"/>
      `;
      mouthSVG = `<path d="M53,80 Q60,74 67,80" fill="none" stroke="#3b1f2b" stroke-width="2.5" stroke-linecap="round"/>`;
      fxSVG = `<circle cx="45" cy="20" r="4" fill="none" stroke="#f59e0b" stroke-width="2"/><circle cx="76" cy="20" r="4" fill="none" stroke="#f59e0b" stroke-width="2"/>`;
    } else {
      // Normal sparkling anime eyes
      eyesSVG = `
        <ellipse cx="45" cy="64" rx="7" ry="8" fill="#2e1828"/>
        <ellipse cx="75" cy="64" rx="7" ry="8" fill="#2e1828"/>
        <ellipse cx="45" cy="66" rx="5.6" ry="5.6" fill="${ch.eyeColor}"/>
        <ellipse cx="75" cy="66" rx="5.6" ry="5.6" fill="${ch.eyeColor}"/>
        <circle cx="42.5" cy="61" r="2.7" fill="#fff"/>
        <circle cx="72.5" cy="61" r="2.7" fill="#fff"/>
        <circle cx="47.5" cy="68" r="1.3" fill="#fff" opacity="0.85"/>
        <circle cx="77.5" cy="68" r="1.3" fill="#fff" opacity="0.85"/>
      `;
      mouthSVG = `<path d="M54,77 Q60,83 66,77" fill="none" stroke="#3b1f2b" stroke-width="2.4" stroke-linecap="round"/>`;
    }

    return `
      <svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="bg_${ch.id}_${expr}" cx="50%" cy="38%" r="65%">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="100%" stop-color="${ch.tint}"/>
          </radialGradient>
        </defs>
        <rect width="120" height="120" fill="url(#bg_${ch.id}_${expr})"/>
        ${hairBack}
        <!-- Chibi Torso & Outfit -->
        <path d="M34,116 Q38,91 60,91 Q82,91 86,116 Z" fill="${ch.outfitMain}" stroke="${ch.hairShade}" stroke-width="2"/>
        <path d="M46,93 L60,104 L74,93" fill="${ch.outfitSub}" stroke="${ch.hairShade}" stroke-width="1.5"/>
        <!-- Neck & Face -->
        <rect x="54" y="83" width="12" height="12" rx="5" fill="${skinShade}"/>
        <ellipse cx="60" cy="63" rx="30" ry="27" fill="${skin}" stroke="#d9a07e" stroke-width="1.8"/>
        <!-- Cute Ears -->
        <circle cx="30" cy="65" r="5" fill="${skin}"/>
        <circle cx="90" cy="65" r="5" fill="${skin}"/>
        <!-- Rosy Blush -->
        <ellipse cx="38" cy="72" rx="6" ry="3.2" fill="${blush}" opacity="0.48"/>
        <ellipse cx="82" cy="72" rx="6" ry="3.2" fill="${blush}" opacity="0.48"/>
        ${eyesSVG}
        ${mouthSVG}
        ${hairFront}
        ${accessorySVG}
        ${fxSVG}
      </svg>
    `;
  },

  /**
   * Draws the lively animated chibi character sprite standing under the playfield
   */
  drawCanvasChibi(ctx, ch, x, y, scale, state) {
    const {
      time = 0,
      holdingCount = 0,
      actionBounce = 0,
      danger = false,
      celebrating = false,
      frozen = false
    } = state;

    const bob = Math.sin(time * (danger ? 14 : 6)) * (danger ? 2.5 : 1.8);
    const squashX = 1 + actionBounce * 0.16;
    const squashY = 1 - actionBounce * 0.14;

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(scale * squashX, scale * squashY);

    // Ground shadow
    ctx.fillStyle = 'rgba(70, 40, 95, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 22, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute Body / Outfit
    ctx.fillStyle = ch.outfitMain;
    ctx.strokeStyle = ch.hairShade;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-13, 2, 26, 18, 9);
    ctx.fill();
    ctx.stroke();

    // Ribbon / Collar accent
    ctx.fillStyle = ch.outfitSub;
    ctx.beginPath();
    ctx.moveTo(-7, 4);
    ctx.lineTo(0, 12);
    ctx.lineTo(7, 4);
    ctx.closePath();
    ctx.fill();

    // Arms (raised up when holding coins or celebrating!)
    const armAngle = holdingCount > 0 || celebrating ? -1.15 : 0.45;
    ctx.strokeStyle = '#ffe4d0';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';

    // Left arm
    ctx.beginPath();
    ctx.moveTo(-11, 7);
    ctx.lineTo(-11 - Math.cos(armAngle) * 11, 7 + Math.sin(armAngle) * 12);
    ctx.stroke();

    // Right arm
    ctx.beginPath();
    ctx.moveTo(11, 7);
    ctx.lineTo(11 + Math.cos(armAngle) * 11, 7 + Math.sin(armAngle) * 12);
    ctx.stroke();

    // Back Hair
    ctx.fillStyle = ch.hairShade;
    ctx.beginPath();
    ctx.arc(0, -10, 18.5, 0, Math.PI * 2);
    ctx.fill();

    if (ch.id === 'mikan') {
      // Bouncy twin tails
      ctx.fillStyle = ch.hairMain;
      ctx.beginPath();
      ctx.ellipse(-19, -4, 6, 10, 0.3, 0, Math.PI * 2);
      ctx.ellipse(19, -4, 6, 10, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (ch.id === 'luna') {
      // Twin buns
      ctx.fillStyle = ch.hairMain;
      ctx.beginPath();
      ctx.arc(-17, -15, 7, 0, Math.PI * 2);
      ctx.arc(17, -15, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chibi Head
    ctx.fillStyle = '#ffe4d0';
    ctx.strokeStyle = '#d9a07e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -8, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hair Bangs
    ctx.fillStyle = ch.hairMain;
    ctx.beginPath();
    ctx.arc(0, -11, 16, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineTo(14, -8);
    ctx.lineTo(7, -13);
    ctx.lineTo(0, -8);
    ctx.lineTo(-7, -13);
    ctx.lineTo(-14, -8);
    ctx.closePath();
    ctx.fill();

    // Eyes
    if (celebrating) {
      ctx.strokeStyle = '#3b1f2b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-6, -5, 3.2, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6, -5, 3.2, Math.PI, 0);
      ctx.stroke();
    } else {
      ctx.fillStyle = ch.eyeColor;
      ctx.beginPath();
      ctx.ellipse(-5.8, -5.5, 3, 3.6, 0, 0, Math.PI * 2);
      ctx.ellipse(5.8, -5.5, 3, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Eye highlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6.8, -7, 1.3, 0, Math.PI * 2);
      ctx.arc(4.8, -7, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Blush
    ctx.fillStyle = 'rgba(255, 130, 160, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-9.5, -2.5, 3, 1.6, 0, 0, Math.PI * 2);
    ctx.ellipse(9.5, -2.5, 3, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head Accessory
    if (ch.id === 'mikan') {
      ctx.fillStyle = ch.outfitSub;
      ctx.beginPath();
      ctx.moveTo(-14, -18); ctx.lineTo(-11, -28); ctx.lineTo(-4, -21); ctx.closePath();
      ctx.moveTo(14, -18); ctx.lineTo(11, -28); ctx.lineTo(4, -21); ctx.closePath();
      ctx.fill();
    } else if (ch.id === 'lilu') {
      ctx.fillStyle = '#4338ca';
      ctx.beginPath();
      ctx.ellipse(0, -22, 18, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-11, -22); ctx.lineTo(5, -37); ctx.lineTo(11, -22); ctx.closePath();
      ctx.fill();
    } else if (ch.id === 'sota') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-14, -22, 28, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.roundRect(-11, -20.5, 9, 4, 2);
      ctx.roundRect(2, -20.5, 9, 4, 2);
      ctx.fill();
    } else if (ch.id === 'luna') {
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -23, 14, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Frozen frost aura
    if (frozen) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.35)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-22, -32, 44, 54, 12);
      ctx.fill();
      ctx.stroke();
    }

    // Danger sweat drop
    if (danger) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(17, -14, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
};
