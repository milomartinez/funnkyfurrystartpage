import { createApp } from 'vue';

import { t, uiLocale } from '@/browser';
import App from './App.vue';
import './styles/theme.css';

const { lang, dir } = uiLocale();
document.documentElement.lang = lang;
document.documentElement.dir = dir;
document.title = t('newtabTitle');

createApp(App).mount('#app');
