import getHobbyData from './hobby.js';

export default function () {
  const logs = getHobbyData();
  const latest = Object.keys(logs).findLast(year => logs[year].length);
  return {
    photos: 'https://chrismcleod.photos/',
    paintslam: latest ? `/paintslam/${latest}/` : null
  };
}
