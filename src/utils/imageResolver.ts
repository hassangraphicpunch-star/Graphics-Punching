/**
 * Universal Image Path & Asset Resolver
 * Ensures all image paths (relative, imported, absolute, or filename-only)
 * resolve cleanly across development and production environments.
 */

import msDragonImg from '../assets/images/ms_dragon_embroidery_1787087913479.webp';
import kingTigerMartialArtsImg from '../assets/images/king_tiger_martial_arts_embroidery_1787610892805.webp';
import huntHorseHoundImg from '../assets/images/hunt_horse_hound_embroidery_1787610913777.webp';
import kingTigerImg from '../assets/images/king_tiger_embroidery_1787087896562.webp';
import banditCowboyImg from '../assets/images/bandit_cowboy_embroidery_1787606674472.webp';
import dogOutlineImg from '../assets/images/dog_outline_embroidery_1787606697784.webp';
import azTurfLandscapeImg from '../assets/images/az_turf_landscape_embroidery_1787254348932.webp';
import breedersCupGoldImg from '../assets/images/breeders_cup_gold_embroidery_1787254367874.webp';
import malakoffTigersImg from '../assets/images/malakoff_tigers_embroidery_1787254388435.webp';
import modernDieselPerfImg from '../assets/images/modern_diesel_perf_embroidery_1787254407988.webp';
import scottsTowingWreckerImg from '../assets/images/scotts_towing_wrecker_embroidery_1787254427840.webp';
import betancourtDiceCherriesImg from '../assets/images/betancourt_dice_cherries_embroidery_1787180335506.webp';
import bevraVintageRacingImg from '../assets/images/bevra_vintage_racing_embroidery_1787180345576.webp';
import hollyJollyBarrelRaceImg from '../assets/images/holly_jolly_barrel_race_embroidery_1787180354979.webp';
import theBarnJoyCreekImg from '../assets/images/the_barn_joy_creek_embroidery_1787180364512.webp';
import fighterBeeImg from '../assets/images/fighter_bee_embroidery_1787166502000.webp';
import flyingNitroImg from '../assets/images/flying_nitro_embroidery_1787166524293.webp';
import tornadoesCrestImg from '../assets/images/tornadoes_crest_embroidery_1787166550084.jpg';
import dogHouseImg from '../assets/images/dog_house_embroidery_1787087934199.webp';
import turkeySlayersImg from '../assets/images/turkey_slayers_embroidery_1787087952285.jpg';
import twoBearsImg from '../assets/images/two_bears_embroidery_1787087971119.webp';
import freshLookImg from '../assets/images/fresh_look_embroidery_1787087880478.webp';
import dezertwulfImg from '../assets/images/dezertwulf_embroidery_1787087863366.jpg';
import purpleHorseWrestlingImg from '../assets/images/purple_horse_wrestling_1787082542654.webp';
import fortIrwinFirefightersImg from '../assets/images/fort_irwin_crest_1787605875058.webp';
import bagleyFlyersImg from '../assets/images/bagley_flyers_vector_1787606356817.webp';
import mcallenPoliceImg from '../assets/images/mcallen_police_badge_1787082488069.webp';
import intlFallsLibraryImg from '../assets/images/intl_falls_library_vector_1787080604886.webp';
import alfajoresCookiesImg from '../assets/images/alfajores_cookies_vector_1787080582084.webp';
import backWoodsImg from '../assets/images/back_woods_vector_1787080020936.webp';
import girlsWannaHaveFunImg from '../assets/images/girls_wanna_have_fun_color_sep_1787012045765.webp';
import countryMarketFreshMeatsImg from '../assets/images/country_market_sweet_treats_1787080594066.webp';
import northEasternUtilitiesImg from '../assets/images/northeastern_utilities_vector_1787011793570.webp';
import stxArcheryImg from '../assets/images/stx_archery_emblem_1787082572809.webp';
import thumbPrintLeafImg from '../assets/images/fingerprint_leaf_vector_1787082593385.webp';
import arabiaHotRodsImg from '../assets/images/arabia_hot_rods_vector_1787079998691.webp';
import catfishingHeroesImg from '../assets/images/catfishing_heroes_vector_1787080036259.webp';
import littleforkElementaryImg from '../assets/images/littlefork_elementary_track_1787080614547.webp';
import portCityBandImg from '../assets/images/port_city_band_logo_1787082507709.webp';
import poweredByCommunityImg from '../assets/images/powered_by_community_shirt_1787082523357.webp';
import embroideredPatchImg from '../assets/images/embroidered_patch_showcase_1793985372586.webp';
import jacketPatchImg from '../assets/images/jacket_patch_showcase_1793985392750.webp';
import capPatchImg from '../assets/images/cap_patch_showcase_1793985412116.webp';
import backpackPatchImg from '../assets/images/backpack_patch_showcase_1793985413907.webp';
import chenillePatchImg from '../assets/images/chenille_patch_showcase_1793985415782.webp';
import pvcPatchImg from '../assets/images/pvc_patch_showcase_1793985416052.webp';
import leatherPatchImg from '../assets/images/leather_patch_showcase_1793985436728.webp';
import uniformPatchImg from '../assets/images/uniform_patch_showcase_1793985439364.webp';
import hoodiePatchImg from '../assets/images/hoodie_patch_showcase_1793985439969.webp';
import militaryPatchImg from '../assets/images/military_patch_showcase_1793985439509.webp';

// Master lookup table by filename (supports both legacy .jpg and optimized .webp)
const KNOWN_IMAGES_BY_FILENAME: Record<string, string> = {
  'ms_dragon_embroidery_1787087913479.jpg': msDragonImg,
  'ms_dragon_embroidery_1787087913479.webp': msDragonImg,
  'king_tiger_martial_arts_embroidery_1787610892805.jpg': kingTigerMartialArtsImg,
  'king_tiger_martial_arts_embroidery_1787610892805.webp': kingTigerMartialArtsImg,
  'hunt_horse_hound_embroidery_1787610913777.jpg': huntHorseHoundImg,
  'hunt_horse_hound_embroidery_1787610913777.webp': huntHorseHoundImg,
  'king_tiger_embroidery_1787087896562.jpg': kingTigerImg,
  'king_tiger_embroidery_1787087896562.webp': kingTigerImg,
  'bandit_cowboy_embroidery_1787606674472.jpg': banditCowboyImg,
  'bandit_cowboy_embroidery_1787606674472.webp': banditCowboyImg,
  'dog_outline_embroidery_1787606697784.jpg': dogOutlineImg,
  'dog_outline_embroidery_1787606697784.webp': dogOutlineImg,
  'az_turf_landscape_embroidery_1787254348932.jpg': azTurfLandscapeImg,
  'az_turf_landscape_embroidery_1787254348932.webp': azTurfLandscapeImg,
  'breeders_cup_gold_embroidery_1787254367874.jpg': breedersCupGoldImg,
  'breeders_cup_gold_embroidery_1787254367874.webp': breedersCupGoldImg,
  'malakoff_tigers_embroidery_1787254388435.jpg': malakoffTigersImg,
  'malakoff_tigers_embroidery_1787254388435.webp': malakoffTigersImg,
  'modern_diesel_perf_embroidery_1787254407988.jpg': modernDieselPerfImg,
  'modern_diesel_perf_embroidery_1787254407988.webp': modernDieselPerfImg,
  'scotts_towing_wrecker_embroidery_1787254427840.jpg': scottsTowingWreckerImg,
  'scotts_towing_wrecker_embroidery_1787254427840.webp': scottsTowingWreckerImg,
  'betancourt_dice_cherries_embroidery_1787180335506.jpg': betancourtDiceCherriesImg,
  'betancourt_dice_cherries_embroidery_1787180335506.webp': betancourtDiceCherriesImg,
  'bevra_vintage_racing_embroidery_1787180345576.jpg': bevraVintageRacingImg,
  'bevra_vintage_racing_embroidery_1787180345576.webp': bevraVintageRacingImg,
  'holly_jolly_barrel_race_embroidery_1787180354979.jpg': hollyJollyBarrelRaceImg,
  'holly_jolly_barrel_race_embroidery_1787180354979.webp': hollyJollyBarrelRaceImg,
  'the_barn_joy_creek_embroidery_1787180364512.jpg': theBarnJoyCreekImg,
  'the_barn_joy_creek_embroidery_1787180364512.webp': theBarnJoyCreekImg,
  'fighter_bee_embroidery_1787166502000.jpg': fighterBeeImg,
  'fighter_bee_embroidery_1787166502000.webp': fighterBeeImg,
  'flying_nitro_embroidery_1787166524293.jpg': flyingNitroImg,
  'flying_nitro_embroidery_1787166524293.webp': flyingNitroImg,
  'tornadoes_crest_embroidery_1787166550084.jpg': tornadoesCrestImg,
  'dog_house_embroidery_1787087934199.jpg': dogHouseImg,
  'dog_house_embroidery_1787087934199.webp': dogHouseImg,
  'turkey_slayers_embroidery_1787087952285.jpg': turkeySlayersImg,
  'two_bears_embroidery_1787087971119.jpg': twoBearsImg,
  'two_bears_embroidery_1787087971119.webp': twoBearsImg,
  'fresh_look_embroidery_1787087880478.jpg': freshLookImg,
  'fresh_look_embroidery_1787087880478.webp': freshLookImg,
  'dezertwulf_embroidery_1787087863366.jpg': dezertwulfImg,
  'purple_horse_wrestling_1787082542654.jpg': purpleHorseWrestlingImg,
  'purple_horse_wrestling_1787082542654.webp': purpleHorseWrestlingImg,
  'fort_irwin_crest_1787605875058.jpg': fortIrwinFirefightersImg,
  'fort_irwin_crest_1787605875058.webp': fortIrwinFirefightersImg,
  'bagley_flyers_vector_1787606356817.jpg': bagleyFlyersImg,
  'bagley_flyers_vector_1787606356817.webp': bagleyFlyersImg,
  'mcallen_police_badge_1787082488069.jpg': mcallenPoliceImg,
  'mcallen_police_badge_1787082488069.webp': mcallenPoliceImg,
  'intl_falls_library_vector_1787080604886.jpg': intlFallsLibraryImg,
  'intl_falls_library_vector_1787080604886.webp': intlFallsLibraryImg,
  'alfajores_cookies_vector_1787080582084.jpg': alfajoresCookiesImg,
  'alfajores_cookies_vector_1787080582084.webp': alfajoresCookiesImg,
  'back_woods_vector_1787080020936.jpg': backWoodsImg,
  'back_woods_vector_1787080020936.webp': backWoodsImg,
  'girls_wanna_have_fun_color_sep_1787012045765.jpg': girlsWannaHaveFunImg,
  'girls_wanna_have_fun_color_sep_1787012045765.webp': girlsWannaHaveFunImg,
  'country_market_sweet_treats_1787080594066.jpg': countryMarketFreshMeatsImg,
  'country_market_sweet_treats_1787080594066.webp': countryMarketFreshMeatsImg,
  'northeastern_utilities_vector_1787011793570.jpg': northEasternUtilitiesImg,
  'northeastern_utilities_vector_1787011793570.webp': northEasternUtilitiesImg,
  'stx_archery_emblem_1787082572809.jpg': stxArcheryImg,
  'stx_archery_emblem_1787082572809.webp': stxArcheryImg,
  'fingerprint_leaf_vector_1787082593385.jpg': thumbPrintLeafImg,
  'fingerprint_leaf_vector_1787082593385.webp': thumbPrintLeafImg,
  'arabia_hot_rods_vector_1787079998691.jpg': arabiaHotRodsImg,
  'arabia_hot_rods_vector_1787079998691.webp': arabiaHotRodsImg,
  'catfishing_heroes_vector_1787080036259.jpg': catfishingHeroesImg,
  'catfishing_heroes_vector_1787080036259.webp': catfishingHeroesImg,
  'littlefork_elementary_track_1787080614547.jpg': littleforkElementaryImg,
  'littlefork_elementary_track_1787080614547.webp': littleforkElementaryImg,
  'port_city_band_logo_1787082507709.jpg': portCityBandImg,
  'port_city_band_logo_1787082507709.webp': portCityBandImg,
  'powered_by_community_shirt_1787082523357.jpg': poweredByCommunityImg,
  'powered_by_community_shirt_1787082523357.webp': poweredByCommunityImg,
  'embroidered_patch_showcase_1793985372586.jpg': embroideredPatchImg,
  'embroidered_patch_showcase_1793985372586.webp': embroideredPatchImg,
  'jacket_patch_showcase_1793985392750.jpg': jacketPatchImg,
  'jacket_patch_showcase_1793985392750.webp': jacketPatchImg,
  'cap_patch_showcase_1793985412116.jpg': capPatchImg,
  'cap_patch_showcase_1793985412116.webp': capPatchImg,
  'backpack_patch_showcase_1793985413907.jpg': backpackPatchImg,
  'backpack_patch_showcase_1793985413907.webp': backpackPatchImg,
  'chenille_patch_showcase_1793985415782.jpg': chenillePatchImg,
  'chenille_patch_showcase_1793985415782.webp': chenillePatchImg,
  'pvc_patch_showcase_1793985416052.jpg': pvcPatchImg,
  'pvc_patch_showcase_1793985416052.webp': pvcPatchImg,
  'leather_patch_showcase_1793985436728.jpg': leatherPatchImg,
  'leather_patch_showcase_1793985436728.webp': leatherPatchImg,
  'uniform_patch_showcase_1793985439364.jpg': uniformPatchImg,
  'uniform_patch_showcase_1793985439364.webp': uniformPatchImg,
  'hoodie_patch_showcase_1793985439969.jpg': hoodiePatchImg,
  'hoodie_patch_showcase_1793985439969.webp': hoodiePatchImg,
  'military_patch_showcase_1793985439509.jpg': militaryPatchImg,
  'military_patch_showcase_1793985439509.webp': militaryPatchImg,
};

/**
 * Resolves any image path, filename, or URL to a valid, loadable asset URL.
 */
export function resolvePortfolioImageUrl(src?: string | null): string {
  if (!src || typeof src !== 'string' || !src.trim()) {
    return msDragonImg;
  }

  const cleanSrc = src.trim();

  // If it's already a base64 data URL, blob URL, or external absolute URL, return as-is
  if (
    cleanSrc.startsWith('data:') ||
    cleanSrc.startsWith('blob:') ||
    cleanSrc.startsWith('http://') ||
    cleanSrc.startsWith('https://')
  ) {
    return cleanSrc;
  }

  // Extract base filename to check against our master lookup table
  const filename = cleanSrc.split(/[/\\]/).pop() || '';
  if (filename && KNOWN_IMAGES_BY_FILENAME[filename]) {
    return KNOWN_IMAGES_BY_FILENAME[filename];
  }

  // If path starts with src/assets/images without leading slash, add leading slash
  if (cleanSrc.startsWith('src/assets/images/')) {
    return `/${cleanSrc}`;
  }

  // If path starts with assets/images without leading slash, add leading slash
  if (cleanSrc.startsWith('assets/images/')) {
    return `/${cleanSrc}`;
  }

  // If path starts with images/ without leading slash, add leading slash
  if (cleanSrc.startsWith('images/')) {
    return `/${cleanSrc}`;
  }

  // Default return normalized path
  return cleanSrc;
}

export function getFallbackPortfolioImage(): string {
  return msDragonImg;
}
