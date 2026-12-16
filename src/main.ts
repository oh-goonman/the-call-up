import { mountApp } from './ui/app'
import { openStore } from './ui/store'

void openStore().then(store => mountApp(document.querySelector<HTMLElement>('#app')!, store))
