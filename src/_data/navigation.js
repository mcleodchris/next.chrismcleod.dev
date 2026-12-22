import getHobbyData from './hobby.js';

export default function() {
  const years = Object.keys(getHobbyData()).map(Number);
  return {
    photos: 'https://chrismcleod.photos/',
    paintslam: years.length ? `/paintslam/${Math.max(...years)}/` : null
  };
}
