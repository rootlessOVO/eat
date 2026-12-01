import breakfastImg from '../assets/images/breakfast_today_combo_1793918767558.jpg';
import wokLunchImg from '../assets/images/wok_stir_fry_lunch_1793918768775.jpg';
import dinnerImg from '../assets/images/air_fryer_dinner_1793918770202.jpg';
import kitchenFlatlayImg from '../assets/images/kitchen_essentials_flatlay_1793918770150.jpg';
import { RecipeImageKey } from '../data/kitchenPlanner';

export const RECIPE_IMAGE_MAP: Record<RecipeImageKey, string> = {
  noodles: breakfastImg,
  stir_fry: wokLunchImg,
  tofu_porridge: dinnerImg,
  kitchen: kitchenFlatlayImg
};
