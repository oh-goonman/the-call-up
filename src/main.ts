import { mountApp } from './ui/app'
import { onlyTab, openStore } from './ui/store'

const root = document.querySelector<HTMLElement>('#app')!
// 저장은 잠금을 얻은 뒤에 읽어야 다른 탭이 남긴 최신 것을 본다
onlyTab(navigator.locks,
  () => void openStore().then(store => mountApp(root, store)),
  () => { root.textContent = '다른 탭에서 게임이 열려 있습니다. 그 탭을 닫으면 여기서 이어집니다.' })
