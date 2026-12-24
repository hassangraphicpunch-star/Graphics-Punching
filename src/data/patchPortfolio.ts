import embroideredPatchShowcase from '../assets/images/embroidered_patch_showcase_1793985372586.webp';
import jacketPatchShowcase from '../assets/images/jacket_patch_showcase_1793985392750.webp';
import capPatchShowcase from '../assets/images/cap_patch_showcase_1793985412116.webp';
import backpackPatchShowcase from '../assets/images/backpack_patch_showcase_1793985413907.webp';
import chenillePatchShowcase from '../assets/images/chenille_patch_showcase_1793985415782.webp';
import pvcPatchShowcase from '../assets/images/pvc_patch_showcase_1793985416052.webp';
import leatherPatchShowcase from '../assets/images/leather_patch_showcase_1793985436728.webp';
import uniformPatchShowcase from '../assets/images/uniform_patch_showcase_1793985439364.webp';
import hoodiePatchShowcase from '../assets/images/hoodie_patch_showcase_1793985439969.webp';
import militaryPatchShowcase from '../assets/images/military_patch_showcase_1793985439509.webp';

export interface PatchPortfolioItem {
  id: string;
  category: 
    | 'embroidered' 
    | 'jacket' 
    | 'cap' 
    | 'backpack' 
    | 'chenille' 
    | 'pvc' 
    | 'leather' 
    | 'uniform' 
    | 'hoodie' 
    | 'military';
  categoryName: string;
  categoryNumber: number;
  title: string;
  subtitle: string;
  tag: string;
  image: string;
  aspectRatio: string;
  patchDesignNotes: string;
  standaloneDescription: string;
  applicationGarment: string;
  applicationDescription: string;
  stitchCount: string;
  dimensions: string;
  threads: string;
  borderType: string;
  backingType: string;
  turnaround: string;
  formatFiles: string[];
}

export const PATCH_PORTFOLIO_ITEMS: PatchPortfolioItem[] = [
  {
    id: 'patch-01-embroidered-tiger',
    category: 'embroidered',
    categoryName: 'Embroidered Patches',
    categoryNumber: 1,
    title: 'Gold & Crimson Tiger Crest',
    subtitle: 'High-Density Rayon Embroidery with Overlocked Merrowed Border',
    tag: '100% Embroidery',
    image: embroideredPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Intricate dual-tone tatami underlay with raised satin needlework across facial whiskers and fangs, framed by a continuous gold overlocked merrow border.',
    standaloneDescription: 'LEFT: Standalone embroidered patch on crisp studio background highlighting vibrant Madeira rayon threads, multi-directional fill stitching, and heavy poly-cotton twill foundation.',
    applicationGarment: 'Black Canvas Workwear & Moto Jacket',
    applicationDescription: 'RIGHT: Seamlessly machine-stitched onto a heavyweight black canvas work jacket with reinforced perimeter anchoring and realistic thread sheen under natural directional studio lighting.',
    stitchCount: '28,450 Stitches',
    dimensions: '3.5" × 3.5" Circular',
    threads: 'Madeira Polyneon 40wt & Metallic Gold Thread',
    borderType: 'Traditional Overlocked Merrowed Border',
    backingType: 'Heat-Seal / Iron-On & Optional Hook & Loop',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.DSB', '.EMB', '.PDF Production Sheet'],
  },
  {
    id: 'patch-02-jacket-eagle',
    category: 'jacket',
    categoryName: 'Jacket Patches',
    categoryNumber: 2,
    title: 'Shield Eagle Flight Emblem',
    subtitle: 'Heavy-Duty Trucker & Varsity Jacket Embroidery',
    tag: 'Denim & Varsity',
    image: jacketPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Classic heraldic eagle crest engineered with pull-compensated underlay to prevent fabric cupping on stiff outerwear materials.',
    standaloneDescription: 'LEFT: Complete standalone embroidered crest with sharp wing-feather layering, crisp lettering, and smooth satin border edge.',
    applicationGarment: 'Vintage Blue Denim Trucker Jacket',
    applicationDescription: 'RIGHT: Sewn directly onto the upper chest and pocket panel of a stonewashed blue denim jacket, contouring realistically around denim seams and rivets.',
    stitchCount: '34,200 Stitches',
    dimensions: '4.0" × 3.5" Shield',
    threads: 'Robison-Anton Super Strength Rayon',
    borderType: 'Laser-Cut Heat-Sealed Edge with Satin Rim',
    backingType: 'Industrial Heavy Sew-On Twill',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.EMB', '.PDF Production Sheet'],
  },
  {
    id: 'patch-03-cap-mountain',
    category: 'cap',
    categoryName: 'Cap Patches',
    categoryNumber: 3,
    title: 'Highland Summit Adventure',
    subtitle: 'Low-Profile Curved Cap & Snapback Embroidery',
    tag: 'Headwear Curved',
    image: capPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Specially digitized from center-out to accommodate curved baseball cap clamping fixtures without distortion or needle breakage.',
    standaloneDescription: 'LEFT: Standalone circular outdoor emblem featuring sunburst mountain ridges, fine pine forest silhouettes, and crisp perimeter border.',
    applicationGarment: 'Charcoal Gray 6-Panel Snapback Cap',
    applicationDescription: 'RIGHT: Stitched onto the front crown of a 6-panel snapback cap, flexing across the center seam with flush needle anchoring and authentic fabric creasing.',
    stitchCount: '19,800 Stitches',
    dimensions: '2.5" × 2.5" Circular',
    threads: 'Gunold Poly 40wt Matte Finish',
    borderType: 'Tight 3.5mm Merrowed Outer Rim',
    backingType: 'Thermo-Plastic Cap Stiffener Backing',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.EMB', '.PDF Production Sheet'],
  },
  {
    id: 'patch-04-backpack-compass',
    category: 'backpack',
    categoryName: 'Backpack Patches',
    categoryNumber: 4,
    title: 'North Compass Expedition',
    subtitle: 'Weather-Resistant Outdoor Gear Patch',
    tag: 'Outdoor Cordura',
    image: backpackPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Hexagonal geometry with bold cardinal needlework and high-contrast navigational markers built for extreme outdoor durability.',
    standaloneDescription: 'LEFT: Standalone geometric emblem with high stitch density, sharp compass points, and clean border finish.',
    applicationGarment: 'Olive Green Cordura Tactical Backpack',
    applicationDescription: 'RIGHT: Stitched onto the exterior front pocket of an olive green ballistic Cordura backpack, integrating seamlessly alongside nylon MOLLE webbing.',
    stitchCount: '24,150 Stitches',
    dimensions: '3.25" × 3.25" Hexagon',
    threads: 'UV-Stabilized Polyester Thread',
    borderType: 'Double-Reinforced Merrowed Border',
    backingType: 'Military-Spec Hook & Loop (Velcro Brand)',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.DSB', '.EMB'],
  },
  {
    id: 'patch-05-chenille-letterman',
    category: 'chenille',
    categoryName: 'Chenille Patches',
    categoryNumber: 5,
    title: "Varsity Gold & Royal 'B' Crest",
    subtitle: 'Authentic 3D Plush Felt Letterman Patch',
    tag: '3D Chenille Felt',
    image: chenillePatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Plush moss-stitch yarn loops layered onto heavy dual-layer felt base, framed by a tight chain-stitch border for classic collegiate charm.',
    standaloneDescription: 'LEFT: Standalone chenille varsity patch with tactile wool yarn loops, deep dimensional loft, and stiff double-felt edge.',
    applicationGarment: 'Collegiate Navy Wool Letterman Jacket with Leather Sleeves',
    applicationDescription: 'RIGHT: Professionally sewn on the left chest of an authentic wool and cream leather varsity jacket, demonstrating authentic collegiate loft and draping.',
    stitchCount: '16,700 Moss + 8,900 Chain Stitches',
    dimensions: '4.5" × 4.0" Varsity Cut',
    threads: 'Heavy Chenille Acrylic Yarn & Polyester Chain Stitch',
    borderType: 'Double-Layer Felt Border with Chain Stitched Perimeter',
    backingType: 'Rigid Wool Felt Stiffener / Iron-On Adhesion',
    turnaround: 'Standard 24h (Rush 8h)',
    formatFiles: ['.DST', '.PES', '.EMB', '.PDF Production Sheet'],
  },
  {
    id: 'patch-06-pvc-wolf',
    category: 'pvc',
    categoryName: 'PVC Rubber Patches',
    categoryNumber: 6,
    title: 'Tactical Wolf Morale Emblem',
    subtitle: '3D Molded All-Weather Polyvinyl Chloride',
    tag: '100% Waterproof PVC',
    image: pvcPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Sculpted 3D relief mold with recessed perimeter sewing ditch, engineered for all-weather tactical environments and zero fading.',
    standaloneDescription: 'LEFT: Standalone molded rubber patch displaying raised micro-detail relief, matte tactical finish, and clean recessed border channel.',
    applicationGarment: 'Coyote Tan Tactical Bug-Out Pack',
    applicationDescription: 'RIGHT: Mounted via hook-and-loop velcro onto a coyote tan military pack with laser-cut PALS loop fields and realistic gear shadows.',
    stitchCount: 'Molded 3D Tooling CAD / Vector Ditch Stitching',
    dimensions: '3.0" × 3.0" Shield',
    threads: 'Molded PVC Polymer with Heavy Duty Nylon Thread Ditch',
    borderType: 'Recessed Perimeter Sewing Channel (1.5mm Ditch)',
    backingType: 'Heat-Fused Hook & Loop (Velcro Backing)',
    turnaround: 'Standard 12–24h Vector/CAD (Rush 4h)',
    formatFiles: ['.DST', '.AI', '.EPS', '.PDF Vector Tooling Specs'],
  },
  {
    id: 'patch-07-leather-mountain',
    category: 'leather',
    categoryName: 'Leather Patches',
    categoryNumber: 7,
    title: 'Laser-Etched Saddlehide Mountain',
    subtitle: 'Artisanal Debossed & Stitched Full-Grain Leather',
    tag: 'Artisan Leather',
    image: leatherPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Laser-engraved vector relief with burned patina shading and pre-punched perimeter stitch holes for precision hat press application.',
    standaloneDescription: 'LEFT: Standalone saddle-tan genuine leather patch showcasing fine laser-burned mountain line art and natural steerhide grain.',
    applicationGarment: 'Heather Gray Structured Trucker Snapback',
    applicationDescription: 'RIGHT: Stitched flush onto the front buckram of a heather gray trucker hat with contrasting cream saddle-stitch thread.',
    stitchCount: 'Vector Laser Engraved + 1,850 Perimeter Lockstitches',
    dimensions: '3.0" × 2.0" Rectangle with Rounded Corners',
    threads: 'Heavy 207 Bonded Nylon Machine Stitch',
    borderType: 'Beveled Edge with Running Stitch Lock Perimeter',
    backingType: 'High-Temp Thermal Adhesive & Perimeter Stitching',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.AI', '.EPS', '.DXF Laser Path', '.PDF'],
  },
  {
    id: 'patch-08-uniform-security',
    category: 'uniform',
    categoryName: 'Uniform Patches',
    categoryNumber: 8,
    title: 'Metro Security Heraldic Shield',
    subtitle: 'High-Visibility Corporate & Municipal Uniform Insignia',
    tag: 'Official Uniform',
    image: uniformPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Compliant with law enforcement and corporate safety standards: high-contrast typography, sharp star points, and 100% thread coverage.',
    standaloneDescription: 'LEFT: Standalone police/security style shield crest with crisp lettering, metallic silver accents, and continuous merrowed border.',
    applicationGarment: 'Navy Blue Professional Workwear Shirt',
    applicationDescription: 'RIGHT: Machine-sewn onto the shoulder sleeve of a pressed navy blue officer shirt, lying flat with crisp zero-pucker stitching.',
    stitchCount: '31,600 Stitches',
    dimensions: '4.25" × 3.5" Uniform Shield',
    threads: 'Industrial Washable Polyneon & Metallic Silver',
    borderType: 'Heavy 4mm Overlocked Merrowed Edge',
    backingType: 'Wash-Fast Thermoplastic Adhesive / Sew-On Twill',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.DSB', '.EMB', '.PDF Spec Sheet'],
  },
  {
    id: 'patch-09-hoodie-skull-rose',
    category: 'hoodie',
    categoryName: 'Hoodie Patches',
    categoryNumber: 9,
    title: 'Rebel Skull & Wild Rose',
    subtitle: 'Multi-Color Streetwear Heavyweight Fleece Embroidery',
    tag: 'Fleece Streetwear',
    image: hoodiePatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Engineered for stretchy fleece garments with balanced stabilizing underlay to prevent fabric bunching during wash cycles.',
    standaloneDescription: 'LEFT: Standalone circular embroidered patch featuring detailed bone shading, crimson rose petals, and emerald botanical leaves.',
    applicationGarment: 'Heavyweight Charcoal Grey Fleece Hoodie',
    applicationDescription: 'RIGHT: Stitched onto the chest of a heavyweight charcoal fleece hoodie, blending naturally with the brushed cotton weave.',
    stitchCount: '36,800 Stitches',
    dimensions: '3.75" × 3.75" Circular',
    threads: 'Vibrant Madeira Rayon Multi-Color Palette',
    borderType: 'Merrowed Overlock with Red Edge Contrast',
    backingType: 'Flexible Heat-Seal Adhesion + Perimeter Lockstitch',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.EMB', '.PDF Production Sheet'],
  },
  {
    id: 'patch-10-military-valkyrie',
    category: 'military',
    categoryName: 'Military-Style Patches',
    categoryNumber: 10,
    title: 'Special Ops Valkyrie Morale Shield',
    subtitle: 'Mil-Spec Camouflage Tactical Sleeve Emblem',
    tag: 'Mil-Spec Morale',
    image: militaryPatchShowcase,
    aspectRatio: '4:3',
    patchDesignNotes: 'Subdued tactical color palette (olive drab, tan, muted black) with laser-sealed borders designed for military combat apparel.',
    standaloneDescription: 'LEFT: Standalone military insignia with dagger motif, tactical wings, and ultra-dense fill stitching with subdued non-reflective thread.',
    applicationGarment: 'Olive Drab Ripstop Combat Shirt Sleeve',
    applicationDescription: 'RIGHT: Securely anchored onto the velcro loop field on the upper arm sleeve of an olive drab tactical ripstop uniform.',
    stitchCount: '27,300 Stitches',
    dimensions: '3.5" × 3.0" Tactical Shield',
    threads: 'Low-IR Non-Reflective Tactical Poly Threads',
    borderType: 'Laser-Cut Heat-Sealed Edge with Recessed Lockstitch',
    backingType: 'Full-Back Military Hook & Loop (Velcro Brand)',
    turnaround: 'Standard 12–24h (Rush 4–8h)',
    formatFiles: ['.DST', '.PES', '.EXP', '.DSB', '.EMB', '.PDF Spec Sheet'],
  },
];
