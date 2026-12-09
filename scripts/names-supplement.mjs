// 데이터셋에 없거나 부족한 나라를 채우는 직접 쓴 목록. 키: 나라 코드 또는 문화권(latin, en)
const w = s => s.trim().split(/\s+/)
export default {
  latin: {
    first: w(`José Juan Luis Carlos Miguel Pedro Manuel Rafael Francisco Jesús Ángel Víctor Ramón Jorge Fernando Eduardo Ricardo Roberto Alberto Andrés Julio Héctor Óscar Raúl Alexander Gabriel Daniel Diego Javier Mario Sergio Pablo Enrique Felix Cristian Wilson Yoan Yordan Elvis Rubén Gerardo Domingo Santiago Esteban Adrián Joel Wander Johan Franklin Yasiel Aroldis`),
    last: w(`Rodríguez Martínez García López González Pérez Sánchez Ramírez Torres Díaz Hernández Fernández Gómez Cruz Reyes Flores Morales Jiménez Vargas Castillo Rivera Ortiz Romero Mendoza Álvarez Santos Peña Medina Castro Rojas Herrera Aguilar Núñez Guerrero Soto Vásquez Acosta Cabrera Delgado Paredes Ríos Salazar Valdez Pineda Contreras Marte Polanco Batista Guzmán Tejada Mejía Cordero Báez Ventura Almonte Cáceres Montero Colón Cepeda Duarte Figueroa Lara Luna Maldonado Navarro Ochoa Quintero Ruiz Suárez Vega Zapata`),
  },
  en: {
    first: w(`Jake Tyler Ryan Austin Cody Dylan Logan Mason Ethan Noah Caleb Hunter Brandon Kyle Trevor Colton Garrett Spencer Parker Blake Chase Cole Jordan Connor Derek Evan Grant Jared Landon Nolan Owen Preston Riley Sean Travis Wyatt Zach Brett Clint Drew Luke Matt Nick Sam Tom Will Aaron Adam Cory Ian Jack Max`),
    last: w(`Smith Johnson Williams Brown Jones Miller Davis Wilson Anderson Taylor Thomas Moore Martin Jackson Thompson White Harris Clark Lewis Robinson Walker Young Allen King Wright Scott Hill Green Adams Baker Nelson Carter Mitchell Roberts Turner Phillips Campbell Parker Evans Edwards Collins Stewart Morris Murphy Cook Rogers Morgan Cooper Peterson Reed Bailey Bell Kelly Howard Ward Cox Richardson Wood Watson Brooks Bennett Gray Price Hughes Foster Sanders Ross Powell Long Fisher Mills Hunt Grant`),
  },
  KOR: {
    first: w(`Min-jun Seo-jun Do-yun Ha-jun Ji-ho Joon-seo Ye-jun Si-woo Hyun-woo Jun-ho Sung-min Dong-hyun Jae-hyun Tae-yang Woo-jin Seung-hyun Ji-hoon Kang-ho Young-soo Chul-soo Hyung-jin Sang-woo Jin-woo Min-seok Byung-ho Jung-hoon Ki-tae Hee-chan Su-bin Yoon-seo Geon-woo Eun-woo Jae-won Tae-hoon Seok-jin Dae-ho`),
    last: w(`Kim Lee Park Choi Jung Kang Cho Yoon Jang Lim Han Oh Seo Shin Kwon Hwang Ahn Song Yoo Hong Jeon Ko Moon Yang Son Bae Baek Heo Nam Shim Noh Ha Kwak Sung Cha Joo Woo Koo Min Ryu Na Jin Ji Um Chae Won Cheon Bang Gong Hyun`),
  },
  JPN: {
    first: w(`Haruto Yuto Sota Yuki Hayato Ren Takumi Kaito Riku Shota Daiki Kenta Ryota Naoki Taiga Kosei Yuma Shun Hiroki Tomoya Masato Kazuki Ryo Sho Yusei Koki Kota Tsubasa Satoshi Takashi Hideki Ichiro Masahiro Yoshi Kenji`),
    last: w(`Sato Suzuki Takahashi Tanaka Watanabe Ito Yamamoto Nakamura Kobayashi Kato Yoshida Yamada Sasaki Yamaguchi Matsumoto Inoue Kimura Hayashi Shimizu Yamazaki Mori Abe Ikeda Hashimoto Ishikawa Ogawa Goto Okada Hasegawa Murakami Kondo Ishii Saito Sakamoto Endo Aoki Fujii Nishimura Fukuda Ota Miura Okamoto Matsuda Nakagawa Nakano Harada Ono Tamura Takeuchi Kaneko Wada Nakajima Ishida Ueda Morita Hara Shibata Sakai Kudo`),
  },
}
