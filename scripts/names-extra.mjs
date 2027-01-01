// 직접 쓴 보충 목록(2). 키는 names-supplement.mjs와 같고, 두 목록을 합쳐 쓴다.
const w = s => s.trim().split(/\s+/)
// "앞글자: 뒷글자 뒷글자" 줄을 하이픈 이름으로 편다. cap이면 뒷글자도 대문자(대만식)
const pairs = (s, cap = false) => s.trim().split('\n').flatMap(line => {
  const [head, tail] = line.split(':')
  return w(tail).map(t => `${head.trim()}-${cap ? t : t.toLowerCase()}`)
})

export default {
  en: {
    first: w(`
      Aaron Abel Abraham Adam Adrian Aidan Alan Albert Alec Alex Alexander Allen Alvin Andre Andrew Andy Angelo Anthony Antonio Archer Armando Arthur Asher Ashton August Austin Avery
      Barrett Barry Beau Beckett Ben Benjamin Bennett Bernard Bill Billy Blaine Blake Blaze Bo Bobby Boone Brad Braden Bradley Brady Brandon Branson Braxton Brayden Brendan Brennan Brent Brett Brian Bridger Brock Brody Brooks Bruce Bryan Bryant Bryce Bryson Byron
      Cade Caden Caleb Calvin Camden Cameron Carl Carlos Carson Carter Case Casey Cash Cedric Chad Chance Chandler Charles Charlie Chase Chris Christian Christopher Clark Clay Clayton Clifford Clint Cody Colby Cole Colin Collin Colt Colton Connor Conrad Cooper Corbin Corey Cory Craig Crew Cruz Cullen Curtis
      Dakota Dale Dallas Dalton Damian Damon Dane Daniel Danny Dante Darius Darrell Darren Darryl Dave David Davis Dawson Dayton Dean Declan Dennis Derek Derrick Desmond Devin Devon Dexter Dillon Dominic Don Donald Donovan Douglas Drake Drew Duane Duke Dustin Dwayne Dylan
      Easton Eddie Edgar Edward Edwin Eli Elias Elijah Elliot Ellis Emerson Emmett Eric Erik Ernest Ethan Eugene Evan Everett Ezekiel Ezra
      Felix Finn Fletcher Floyd Forrest Francis Frank Franklin Fred Frederick
      Gabe Gabriel Gage Garrett Gary Gavin Gene Geoffrey George Gerald Gideon Gilbert Glen Glenn Gordon Grady Graham Grant Graydon Grayson Greg Gregory Grey Griffin Gunnar Gus Guy
      Hank Harley Harold Harrison Harry Hayden Hayes Heath Hector Henry Herbert Holden Howard Hudson Hugh Hugo Hunter
      Ian Isaac Isaiah Ivan
      Jace Jack Jackson Jacob Jaden Jaime Jake Jalen James Jameson Jamie Jared Jarrett Jarrod Jase Jason Jasper Javier Jax Jaxon Jay Jayce Jayden Jeb Jed Jeff Jeffrey Jensen Jeremiah Jeremy Jermaine Jerome Jerry Jesse Jett Jim Jimmy Joe Joel Joey John Johnny Jon Jonah Jonathan Jordan Jorge Jose Joseph Josh Joshua Josiah Juan Judah Jude Julian Julius Justice Justin
      Kade Kaden Kai Kaleb Kameron Kane Kason Keaton Keegan Keenan Keith Kellan Kellen Kelly Kelvin Ken Kendall Kendrick Kenneth Kenny Kent Kevin Killian King Kingston Kirby Kirk Knox Kobe Kody Kolby Kolton Kurt Kyle Kyler Kyson
      Lamar Lance Landen Landon Lane Larry Lawrence Lawson Layne Lee Leland Leo Leon Leonard Leroy Levi Lewis Liam Lincoln Lloyd Logan London Lonnie Louis Lucas Luis Lukas Luke
      Mack Maddox Major Malachi Malcolm Manuel Marc Marcus Mario Mark Marlon Marshall Martin Marvin Mason Mathew Matt Matthew Maurice Max Maxwell Maverick Melvin Mercer Micah Michael Miguel Mike Miles Miller Milo Mitch Mitchell Mitchel Morgan Moses Myles
      Nash Nate Nathan Nathaniel Neal Neil Nelson Nick Nicholas Nico Nikolas Noah Noel Nolan Norman
      Oliver Omar Orion Oscar Otis Owen
      Pablo Parker Patrick Paul Paxton Payton Pedro Peter Peyton Philip Pierce Porter Preston Price
      Quentin Quincy Quinn Quinton
      Rafael Raiden Ralph Ramon Randall Randy Raul Ray Raymond Reagan Reece Reed Reese Reggie Reid Remington Rex Rhett Rhys Ricardo Richard Rick Ricky Riggs Riley River Robert Roberto Robin Rocco Rocky Rod Roderick Rodney Roger Rohan Roland Roman Romeo Ron Ronald Ronan Rory Ross Rowan Roy Ruben Rudy Russell Ryan Ryder Ryker Rylan
      Sam Samson Samuel Santiago Santos Sawyer Scott Sean Sebastian Sergio Seth Shane Shaun Shawn Shelby Sheldon Shepherd Silas Simon Skyler Slade Solomon Sonny Spencer Stanley Stephen Sterling Steve Steven Stone Sullivan
      Talon Tanner Tate Tatum Taylor Teddy Terrance Terrence Terry Thaddeus Theo Theodore Thomas Tim Timothy Tobias Toby Todd Tom Tommy Tony Trace Travis Trent Trenton Trevor Trey Tripp Tristan Troy Tucker Turner Ty Tyler Tyrone Tyson
      Ulysses
      Vance Vaughn Vernon Vic Victor Vince Vincent
      Wade Walker Wallace Walter Warren Waylon Wayne Wes Wesley Weston Wilder Will William Willie Wilson Winston Wyatt
      Xander Xavier
      Zach Zachary Zack Zane Zander Zayden Zeke Zion`),
    last: [],
  },
  latin: {
    first: w(`
      Abel Abraham Adalberto Adán Adolfo Adrián Agustín Alan Alcides Aldo Alejandro Alex Alexis Alfonso Alfredo Alonso Álvaro Amaury Ambiorix Anderson Andrés Ángel Ángelo Aníbal Anthony Antonio Aramis Argenis Ariel Aristides Armando Arnaldo Arturo Aurelio
      Bartolo Benito Benjamín Bernardo Boris Brayan Braulio Bryan Camilo Carlos Cesar César Cristian Cristóbal Cristopher
      Daniel Danilo Danny Darío Darwin David Dayron Deivi Deivy Denny Diego Diógenes Domingo Douglas
      Edgar Edgardo Edinson Edison Edmundo Eduardo Eduar Edward Edwar Efraín Eider Elías Eliezer Eliseo Elvis Emanuel Emilio Emmanuel Endy Enmanuel Enrique Erasmo Eric Erick Ernesto Esmil Esteban Estevan Eudy Eusebio Ezequiel
      Fabián Fausto Federico Felipe Félix Fernando Fidel Framber Francis Francisco Franklin Franmil Franyer Freddy Fredy
      Gabriel Gaspar Geraldo Gerardo Germán Gilberto Gonzalo Gregorio Gregory Guillermo Gustavo
      Hanser Hansel Harold Héctor Heliot Henry Heriberto Hernán Hilario Horacio Hugo Humberto
      Ignacio Iker Ildemaro Isaac Isaías Ismael Israel Iván
      Jacobo Jadher Jairo Jaime Javier Jean Jefry Jeison Jeremías Jerónimo Jesús Jhonny Jhoan Jimmy Joan Joaquín Joel Johan Johel John Jonathan Jonder Jordan Jorge José Josué Juan Julián Julio Junior
      Keibert Kelvin Kendry Kenny Kervin Kevin
      Lázaro Leandro Leobaldo Leonardo Leonel Leonys Liván Lorenzo Lucas Luis
      Maikel Manny Manuel Marcelo Marco Marcos Mariano Mario Martín Marwin Mateo Matías Mauricio Maximiliano Maykel Melvin Michael Miguel Moisés
      Nelson Néstor Nicolás Noel Norberto Norge
      Octavio Odalis Omar Orlando Oscar Óscar Oswaldo Osvaldo Oswaldo Owen
      Pablo Pascual Patricio Paulo Pedro Porfirio
      Rafael Raimel Ramiro Ramón Randy Raúl Ray Reinaldo Renato René Reyes Reynaldo Ricardo Rigoberto Roberto Robinson Rodolfo Rodrigo Rogelio Rolando Román Ronald Ronel Ronny Rosario Rubén Rubby
      Salomón Salvador Samuel Santiago Santos Saúl Sebastián Sergio Silvino Simón Starlin Stiward
      Tadeo Teodoro Tirso Tobías Tomás
      Ubaldo Ulises Uriel
      Valentín Vicente Víctor Vladimir
      Wander Wandy Welington Wellington Wendell Wilfredo Wilkin Willian Wilmer Wilson Wilton
      Xavier Yadiel Yael Yainer Yamil Yandy Yoan Yoel Yohan Yonathan Yordano Yorman Yosvani Yunel
      Zacarías`),
    last: [],
  },
  KOR: {
    first: pairs(`
      Beom: Jun Seok Su Ho Woo Jin
      Byung: Ho Hun Hyun Gyu Chan Kyu Woo
      Chan: Ho Hyuk Woo Young Gyu Hee Seung
      Chang: Min Ki Woo Yong Hyun Seok Mo
      Chul: Woo Ho Min Soon Hyun
      Dae: Han Ho Sung Hyun Eun Young Woo In
      Do: Hyun Yun Hun Young Kyun Won Bin
      Dong: Hyun Min Wook Ju Hee Hun Joo Won Geon Yeob
      Eun: Ho Woo Sung Chan Seong
      Geon: Woo Hee Ho Chang Yeong
      Gun: Ho Woo Chang Hee
      Gyu: Min Jin Tae Hyun Seong
      Ha: Joon Neul Min Seong Yul
      Han: Bin Sol Seok Joo Gyeol Wool
      Hee: Chan Seop Jun Soo Gwan Dong
      Ho: Jun Yeon Seong Joon Jae
      Hyeok: Jun Soo Min Jin
      Hyun: Woo Jun Soo Seok Bin Jong Min Ho Chul Sik Seung
      In: Ho Seok Hyuk Soo Bum
      Jae: Hyun Min Won Woo Hun Sung Seok Young Gyun Yeol Hwan Bum Il Yoon
      Ji: Ho Hoon Sung Won Hwan Seok Chan Hyuk Man Wan Young
      Jin: Woo Ho Young Seok Hyuk Su Sung Won
      Jong: Ho Min Hyun Wook Hoon Seok Beom Gil Kook
      Joo: Won Hyung Chan Ho Sung
      Joon: Seo Young Hyuk Ho Seok Woo Soo Pyo
      Jung: Hoon Woo Ho Min Hyun Soo Won Yong Hoo Bum Seok
      Ki: Hyun Tae Bum Hoon Yong Woong Joo
      Kwang: Hyun Ho Su Min Yun
      Kyung: Min Ho Soo Tae Hyun Mo
      Min: Jun Ho Seok Hyuk Woo Ki Soo Jae Sung Gyu Chul Hwan Kyu
      Myung: Jin Soo Ki Hwan
      Sang: Hoon Hyun Min Woo Su Baek Woo Kyu Young Soo
      Seok: Jin Hwan Min Ho Woo
      Seong: Hun Min Ho Bin Jae Han Yeop Beom
      Seung: Ho Hyun Min Woo Yeop Jun Hwan Jin Yong Ki Taek Won
      Shi: Hwan Woo Hoon
      Su: Bin Min Hyun Ho Chang
      Sung: Hyun Min Ho Woo Bum Joon Hoon Kwon Yong Jin Bin
      Tae: Yang In Hyun Min Gyun Hoon Woong Hyung Kyung Yeon Ho
      Tae: Gon Jin Seok
      Won: Jun Ho Seok Bin Tae Jung
      Woo: Jin Ram Seok Suk Chan Young Joo Sung Ri
      Yeong: Ha Jun Min Woong Chan Hoon
      Yong: Joon Soo Kyu Taek Woo Ho Ki
      Yoon: Ho Sik Hyung Soo Dong
      Young: Min Ho Woo Jun Hoon Pyo Ha Kwang Soo`),
    last: [],
  },
  JPN: {
    first: w(`
      Akihiro Akira Akito Asahi Atsuki Atsushi Ayumu Daichi Daigo Daiki Daisuke Daito Eiji Eisuke Eita Fumiya Gaku Genta Go Goki Haruki Haruto Hayate Hayato Hideaki Hideki Hideo Hideto Hikaru Hiro Hiroaki Hirofumi Hiroki Hiromi Hiroshi Hiroto Hiroya Hiroyuki Hisashi Hitoshi Hodaka Hokuto Hotaka Ibuki Ikki Ikuo Issei Itsuki Jin Jiro Jun Junichi Junpei Junya Kai Kaima Kaito Kakeru Kanata Kazuaki Kazuhiro Kazuki Kazuma Kazunari Kazunori Kazuo Kazushi Kazuya Keigo Keiji Keisuke Keita Kengo Kenichi Kenji Kenshin Kensuke Kenta Kento Kenya Kiyoshi Koga Kohei Koichi Koji Kojiro Koki Kosei Koshiro Kosuke Kota Kotaro Koto Kouhei Kousuke Koya Kunio Kyohei Kyosuke Manato Masahiko Masahiro Masaki Masanori Masaru Masashi Masataka Masato Masaya Masayuki Michiya Minato Mitsuki Mitsuru Munetaka Nao Naoki Naoto Naoya Naoyuki Noboru Nobuhiro Nobutaka Norihiro Noriyuki Osamu Raito Rei Reiji Ren Rikito Riku Rikuto Ritsu Ryo Ryoga Ryohei Ryoichi Ryoji Ryoma Ryosuke Ryota Ryotaro Ryoto Ryoya Ryu Ryuhei Ryuichi Ryuji Ryusei Ryutaro Satoru Satoshi Seiichi Seiji Seiya Shigeki Shinichi Shinji Shinnosuke Shintaro Shinya Shiro Sho Shogo Shohei Shoichi Shoki Shoma Shota Shotaro Shoya Shu Shugo Shuhei Shuichi Shun Shunpei Shunsuke Shuta Sojiro Soma Sora Sosuke Sota Subaru Susumu Tadahito Taichi Taiga Taiki Taisei Taishi Taito Taiyo Takahiro Takanori Takashi Takaya Takayuki Takehiro Takeru Takeshi Taku Takuma Takumi Takuro Takuto Takuya Tatsuhiro Tatsuki Tatsuro Tatsuya Teppei Teruaki Tetsuro Tetsuto Tetsuya Tomoaki Tomohiro Tomoki Tomonori Tomoya Toru Toshiki Toshiya Tsubasa Tsuyoshi Wataru Yamato Yasuaki Yasuhiro Yasutaka Yoichi Yosuke Yota Yudai Yugo Yuhei Yuichi Yuito Yuji Yuki Yukinori Yuma Yusei Yushi Yusuke Yuta Yutaka Yuto Yuya`),
    last: w(`
      Abe Adachi Aikawa Aizawa Akiyama Amano Ando Aoki Aoyagi Aoyama Arai Araki Arakawa Arihara Asai Asakura Asano Azuma Baba Chiba Doi Ebina Endo Enomoto Fujii Fujikawa Fujimoto Fujimura Fujinami Fujioka Fujisawa Fujita Fujiwara Fukuda Fukui Fukumoto Fukunaga Fukushima Furukawa Furuta Goto Hagiwara Hamada Hamaguchi Hara Harada Hasegawa Hashimoto Hattori Hayakawa Hayashi Hayata Higa Higashi Higuchi Hirai Hirano Hirata Hiraoka Hirose Honda Honma Horiguchi Horiuchi Hosokawa Hoshino Ibata Ichikawa Ida Igarashi Iguchi Iida Iijima Ikeda Imai Imamura Imanaga Inaba Inagaki Inoue Irie Ise Ishibashi Ishida Ishigami Ishiguro Ishihara Ishii Ishikawa Ishiyama Isobe Ito Iwai Iwamoto Iwasaki Iwase Iwata Izumi Kagawa Kai Kajiwara Kamei Kaneko Kanemoto Kano Kasahara Kashiwagi Kataoka Katayama Kato Katsumata Kawabata Kawaguchi Kawahara Kawai Kawakami Kawamoto Kawamura Kawano Kawasaki Kikuchi Kimoto Kimura Kinoshita Kishi Kitagawa Kitamura Kiyomiya Kobayashi Kodama Koga Koike Koizumi Kojima Komatsu Kondo Konishi Konno Koyama Kubo Kubota Kudo Kumagai Kurihara Kurita Kuroda Kurokawa Kuwahara Maeda Makino Manabe Maru Maruyama Masuda Matsuda Matsui Matsumoto Matsumura Matsunaga Matsuo Matsuoka Matsushita Matsuyama Mikami Minami Mitsui Miura Miyagawa Miyagi Miyahara Miyake Miyamoto Miyanishi Miyata Miyazaki Mizuno Mizutani Mochizuki Mori Morikawa Morimoto Morioka Morishita Morita Moriyama Murakami Muramatsu Murata Muto Nagai Nagano Nagao Nagata Nakagawa Nakahara Nakai Nakajima Nakamoto Nakamura Nakanishi Nakano Nakao Nakata Nakayama Naruse Narita Nishida Nishiguchi Nishikawa Nishimoto Nishimura Nishino Nishioka Nishiyama Nitta Noguchi Nomura Nozaki Ochiai Oda Ogata Ogawa Oguri Ohara Ohashi Ohno Ohta Oikawa Oka Okabayashi Okabe Okada Okajima Okamoto Okamura Okazaki Okuda Okumura Omori Onishi Ono Onodera Osaki Oshima Ota Otake Otani Otsuka Ozaki Ozawa Saeki Saito Sakaguchi Sakai Sakakibara Sakamoto Sakata Sakurai Sano Sasaki Sasagawa Sato Sawada Seki Sekiguchi Shibata Shima Shimada Shimazaki Shimizu Shimoda Shimomura Shinjo Shinozaki Shirai Shiraishi Sudo Suga Sugano Sugawara Sugimoto Sugimura Sugita Sugiura Sugiyama Suzuki Tachibana Tada Taguchi Tajima Takada Takagi Takahama Takahashi Takano Takaoka Takayama Takeda Takei Takemoto Takeuchi Taki Tamai Tamaki Tamura Tanabe Tanaka Tani Taniguchi Tanimoto Tashiro Terada Terashima Toda Togo Tojo Tokuda Tomita Toyama Toyoda Tsuchiya Tsuji Tsujimoto Tsukamoto Tsuruoka Uchida Uchikawa Ueda Uehara Ueki Ueno Uesawa Umeda Umemura Uno Uwasawa Wada Wakamatsu Watanabe Yabuki Yagi Yamada Yamagata Yamagishi Yamaguchi Yamakawa Yamamoto Yamamura Yamanaka Yamane Yamashita Yamauchi Yamazaki Yanagi Yanagida Yano Yasuda Yokota Yokoyama Yonekura Yoshida Yoshikawa Yoshimoto Yoshimura Yoshinaga Yoshioka Yuasa`),
  },
  TPE: {
    // 지금까지 쓰던 이름을 그대로 두고 늘린다
    first: [...w(`Chia-Hao Chia-Hung Chia-Wei Chien-Ming Chih-Chieh Chih-Hao Chih-Wei Chun-Chieh Chun-Hsiu Chun-Lin Fu-Te Hao-Wei Hong-Chih Hsien-Hsien Jen-Ho Jyh-Ming Kai-Wei Kuan-Wei Kuan-Yu Li-Jen Po-Jung Po-Yu Sheng-Wei Shih-Hao Tsung-Che Tzu-Wei Wei-Chung Wei-Lun Wei-Ting Yu-Cheng Yu-Chi Yu-Min Yu-Sheng Yen-Ching`), ...pairs(`
      Chia: Cheng Chi Hsien Jui Ming Yu
      Chien: Chih Cheng Hao Hung Liang Wei
      Chih: Cheng Hsien Hung Lung Ming Yuan
      Chun: Hao Hsien Hung Wei Yu Ming
      Hsiang: Hao Wei Yu Lin
      Kuan: Ting Lin Chun Hung
      Po: Chun Hsuan Wei Yen Chieh
      Sheng: Feng Hao Chieh
      Shih: Chieh Wei Peng Hsien
      Tsung: Han Hsien Wei Hao
      Tzu: Chieh Hao Hsien Peng
      Wei: Chieh Hao Hsiang Cheng
      Yen: Wen Hao Wei Ting
      Yu: Chieh Hsien Hsiang Wei Hao Lun
      Cheng: Chieh Hao Yu Wei
      Hung: Wen Yu Chih Chun
      Jui: Hsiang Chang Yang
      Kai: Lun Ting Hsiang
      Ting: Wei Hao An
      Yi: Chun Hao Lei Cheng`, true)],
    last: w(`Chang Chen Cheng Chiang Chou Chu Chuang Fan Fang Feng Ho Hsieh Hsu Hu Huang Hung Kao Kuo Lai Lee Liang Liao Lin Liu Lo Lu Lyu Pan Peng Sung Tai Tseng Tsai Wang Wei Wu Yang Yeh Yu
      Chan Chao Chien Chin Chiu Chung Fu Han Ku Lien Ma Pai Shen Shih Su Sun Teng Tien Ting Tsao Tu Wen Weng Yen Yin Yuan Kang Kung Lan Ni Ouyang Pao Shao Tang Tung Wan Yao`),
  },
  CHN: {
    first: w(`
      An Bang Biao Bin Bo Chao Chen Cheng Chi Chong Chuan Da Dong Fan Fang Fei Feng Fu Gang Guang Gui Hai Han Hang Hao He Heng Hong Hu Hua Huan Hui Ji Jia Jian Jiang Jie Jin Jing Jun Kai Kang Ke Kun Lei Li Liang Lin Long Lu Lun Mao Meng Min Ming Nan Ning Peng Pin Ping Qi Qian Qiang Qing Qiu Quan Ran Rong Rui Shan Shao Sheng Shi Shuai Shuang Song Tao Teng Tian Ting Tong Wei Wen Wu Xi Xian Xiang Xiao Xin Xing Xiong Xu Xuan Yan Yang Yao Ye Yi Yin Ying Yong You Yu Yuan Yue Yun Ze Zhan Zhen Zheng Zhi Zhong Zhou Zhu Zhuang Zi Zong
      Haoran Yuxuan Zihao Yuchen Haoyu Zixuan Junjie Yifan Mingyu Tianyu Zhihao Haotian Jiahao Wenhao Yuhang Junhao Zhiyuan Jianhua Jianjun Xiaoming Xiaolong Guoqiang Zhiqiang Jianguo Wenjie Bowen Ruiyang Chengyu Hongwei Dapeng Yunfei Tianle Jiaqi Kaiwen Lichen Zeyu Xinyu Boyang Yichen Junxi`),
    last: w(`Cai Cao Chang Chen Cheng Cui Dai Deng Ding Dong Du Duan Fan Fang Feng Fu Gao Ge Gong Gu Guan Guo Han Hao He Hong Hou Hu Hua Huang Ji Jia Jiang Jin Kang Kong Lai Lei Li Lian Liang Liao Lin Liu Long Lu Luo Lv Ma Mao Meng Mi Mo Mu Niu Ou Pan Pang Pei Peng Qi Qian Qiao Qin Qiu Ren Shao Shen Sheng Shi Song Su Sun Tan Tang Tao Tian Tong Wan Wang Wei Wen Weng Wu Xia Xiang Xiao Xie Xing Xiong Xu Xue Yan Yang Yao Ye Yi Yin Yu Yuan Yue Zeng Zhai Zhan Zhang Zhao Zheng Zhong Zhou Zhu Zhuang Zou`),
  },
  BRA: {
    first: w(`
      Adriano Afonso Alan Alberto Alex Alexandre Alisson Allan Amaury Anderson André Antônio Arthur Augusto Benício Benjamin Bernardo Breno Bruno Caio Calebe Carlos Cauã Celso César Cícero Cláudio Cleber Cristiano Daniel Danilo Davi Denis Diego Diogo Douglas Éder Edson Eduardo Elias Emanuel Emerson Enzo Erick Evandro Everton Fabiano Fábio Fabrício Felipe Fernando Flávio Francisco Frederico Gabriel Geovane Gilberto Giovanni Guilherme Gustavo Heitor Hélio Henrique Hugo Igor Isaac Ítalo Iuri Ivan Jair Jean Jefferson Jhonatan João Joaquim Jonas Jorge José Juliano Júlio Kaique Kauan Kléber Leandro Leonardo Lorenzo Luan Lucas Luciano Luiz Maicon Marcelo Márcio Marco Marcos Mário Mateus Matheus Maurício Max Michel Miguel Moisés Murilo Nathan Nelson Nicolas Noah Otávio Pablo Patrick Paulo Pedro Pietro Rafael Ramon Raul Renan Renato Ricardo Roberto Robson Rodolfo Rodrigo Rogério Romário Ronaldo Ruan Samuel Sandro Saulo Sérgio Sidney Silas Tales Tarcísio Thales Théo Thiago Tiago Tomás Ubiratan Valdir Vanderlei Vicente Victor Vinícius Vítor Wagner Wallace Wanderson Washington Wellington Wesley Willian Yago Yan Yuri`),
    last: w(`
      Abreu Aguiar Albuquerque Alencar Almeida Alves Amaral Amorim Andrade Antunes Aragão Araújo Arruda Assis Azevedo Bandeira Barbosa Barreto Barros Bastos Batista Bentes Bezerra Bittencourt Borba Borges Braga Brandão Brito Bueno Cabral Caldeira Câmara Camargo Campos Cardoso Carneiro Carvalho Castro Cavalcante Chagas Chaves Coelho Conceição Cordeiro Correia Costa Coutinho Couto Cruz Cunha Dantas Dias Diniz Domingues Duarte Esteves Falcão Farias Fernandes Ferraz Ferreira Figueiredo Fonseca Fontes Fortes Franco Freire Freitas Furtado Galvão Garcia Gaspar Godinho Godoy Gomes Gonçalves Gouveia Guedes Guerra Guimarães Henriques Jesus Junqueira Lacerda Leal Leite Lemos Lima Linhares Lira Lobato Lobo Lopes Loureiro Macedo Machado Maciel Magalhães Maia Marinho Marques Martins Matos Medeiros Meireles Mello Mendes Mendonça Menezes Mesquita Miranda Monteiro Moraes Moreira Morais Moura Muniz Nakamura Nascimento Neves Nogueira Nunes Oliveira Pacheco Paiva Passos Paz Pedrosa Peixoto Pena Pereira Peres Pimenta Pimentel Pinheiro Pinto Pires Pontes Porto Prado Quadros Queiroz Ramos Rangel Reis Resende Ribeiro Rios Rocha Rodrigues Sá Salazar Sales Salgado Sampaio Santana Santiago Santos Saraiva Sato Seixas Serra Severino Silva Silveira Simões Siqueira Soares Sobral Souza Tanaka Tavares Teixeira Teles Toledo Torres Trindade Valadares Valente Vargas Vasconcelos Vaz Veiga Veloso Viana Vidal Vieira Vilela Xavier Yamamoto`),
  },
  CZE: {
    first: w(`
      Adam Alan Albert Aleš Alexandr Alois Antonín Arnošt Bedřich Bohdan Bohumil Bohumír Bohuslav Boris Břetislav Čeněk Ctibor Ctirad Dalibor Daniel David Dominik Dušan Eduard Emil Erik Filip František Gabriel Hubert Hynek Igor Ivan Ivo Jakub Jan Jáchym Jaromír Jaroslav Jindřich Jiří Jonáš Josef Julius Kamil Karel Kryštof Květoslav Ladislav Leoš Libor Lubomír Luboš Luděk Ludvík Lukáš Marcel Marek Martin Matěj Matouš Matyáš Maxim Michael Michal Mikuláš Milan Miloslav Miloš Mirek Miroslav Mojmír Norbert Oldřich Oliver Ondřej Otakar Patrik Pavel Petr Přemysl Radek Radim Radomír Radoslav René Richard Robert Robin Roman Rostislav Rudolf Samuel Sebastian Šimon Slavomír Stanislav Svatopluk Štěpán Tadeáš Theodor Tibor Tomáš Václav Valentin Viktor Vilém Vít Vítězslav Vladimír Vladislav Vlastimil Vojtěch Vratislav Zbyněk Zdeněk Zikmund Zbyšek`),
    last: [],
  },
  ITA: {
    first: w(`
      Adriano Agostino Alberto Aldo Alessandro Alessio Alfonso Alfredo Amedeo Andrea Angelo Antonio Armando Arturo Aurelio Bartolomeo Benedetto Benito Bernardo Bruno Calogero Camillo Carlo Carmelo Carmine Cesare Christian Ciro Claudio Corrado Cosimo Cristian Cristiano Damiano Daniele Dante Dario Davide Diego Dino Domenico Donato Edoardo Elia Elio Emanuele Emilio Enrico Enzo Ettore Eugenio Fabio Fabrizio Fausto Federico Felice Ferdinando Filippo Flavio Franco Francesco Fulvio Gabriele Gaetano Gennaro Gerardo Giacomo Giancarlo Gianluca Gianluigi Gianni Gino Gioele Giordano Giorgio Giovanni Giulio Giuseppe Graziano Gregorio Guido Ivan Ivano Jacopo Lamberto Leandro Leonardo Livio Lorenzo Luca Luciano Lucio Luigi Manuel Marcello Marco Mariano Mario Marino Martino Massimiliano Massimo Matteo Mattia Maurizio Mauro Michele Mirko Nazzareno Nicola Nicolò Nino Nunzio Oreste Orlando Osvaldo Ottavio Paolo Pasquale Patrizio Pier Piero Pietro Primo Raffaele Raimondo Remo Renato Renzo Riccardo Rinaldo Roberto Rocco Rodolfo Romano Romeo Ruggero Salvatore Samuele Sandro Santo Sauro Sebastiano Sergio Silvano Silvio Simone Stefano Thomas Tiziano Tommaso Tullio Ubaldo Umberto Valentino Valerio Vincenzo Virgilio Vito Vittorio`),
    last: [],
  },
  NED: {
    first: w(`
      Aart Adriaan Aiden Alex Anton Arend Arjan Arnold Arthur Bart Bas Bastiaan Benjamin Bert Bo Boaz Boris Boudewijn Bram Brent Bryan Casper Cas Christiaan Coen Cornelis Daan Daniël Dave David Dean Dennis Dirk Duco Dylan Edwin Emiel Erik Evert Fabian Femke Finn Floris Frank Frans Freek Frits Gerard Gerben Gerrit Gijs Glenn Guus Hans Harm Hendrik Henk Hidde Hugo Huub Ivar Jaap Jack Jacob Jamie Jan Jasper Jelle Jens Jeroen Jesse Jim Job Joep Joey Johan Jonas Joost Joris Jurjen Jurriën Justin Kai Kees Kevin Klaas Koen Lars Lennart Leon Levi Lex Lodewijk Lucas Luuk Maarten Manuel Marc Marcel Marijn Mark Martijn Mats Matthijs Max Maurits Melle Menno Mick Mike Milan Morris Nick Niels Nijs Noah Olaf Olivier Otto Pascal Patrick Paul Pepijn Peter Pieter Pim Quinten Rafaël Ralph Remco Remy Rens Rick Rik Rinus Rob Robert Robin Roel Roland Ron Ruben Rutger Ruud Sam Sander Sem Siem Simon Sjoerd Stan Stef Steven Stijn Sven Teun Thijs Thom Thomas Tijmen Tim Timo Tobias Tom Tygo Vincent Wessel Wietse Willem Wim Wout Wouter Xander Yannick Youri Zeger`),
    last: w(`
      Aalders Aarts Akkerman Baars Bakels Barendse Beekman Beerens Berends Blok Boersma Bolhuis Bongers Boonstra Borst Bouma Boon Braam Brink Broek Buijs Claassen Coenen Cuypers Dam Damen Dekkers Dijkman Doorn Drost Dubois Duin Eijk Elzinga Engelen Faber Feenstra Fokkema Franken Geerts Gerritsen Goossens Graaf Groen Groot Haan Haas Hage Hartman Heijden Hendriks Hermans Hoek Hofman Holwerda Hoogendoorn Houtman Huisman Huizinga Jacobs Janssen Jong Jongsma Kamp Kampen Keizer Kersten Klaassen Klein Kok Koning Kramer Kroes Kroon Kruijer Kuiper Laan Lammers Leeuwen Lindeman Linden Maasdijk Marks Martens Meer Meijers Mertens Mol Molenaar Nauta Nijhuis Nijland Olthof Oosterhuis Otten Pauw Peeters Pijl Poel Pol Postma Prins Raaijmakers Reijnders Reinders Rietveld Roelofs Roos Rutten Sanders Schaap Scheffer Schipper Schouten Schreuder Schuurman Smit Smits Snijders Spijker Stam Steenbergen Sterk Stolk Swinkels Terpstra Timmer Timmermans Tuin Valk Veen Veenstra Velde Verbeek Verhagen Verhoef Verhoeven Verweij Vink Visscher Vlaar Vliet Voogd Vries Wal Walstra Weerd Wentink Wiersma Wijk Willems Wit Witte Wolters Zandstra Zwart Zwarts`),
  },
  ISR: {
    first: w(`
      Adam Adi Aharon Alon Amir Amit Amos Ariel Arik Asaf Avi Avishai Aviv Avner Ayal Barak Baruch Ben Benny Boaz Chaim Dan Daniel Dany Dar Dean Dekel David Dor Doron Dov Dudu Edan Effi Ehud Eial Eitan Elad Elan Eli Eliav Elior Erez Eran Ethan Eyal Ezra Gabi Gadi Gal Gidi Gil Gilad Guy Hadar Hagai Harel Hezi Idan Ido Ilan Inbar Itai Itamar Itzik Kfir Lavi Lior Liran Liron Maor Matan Meir Menachem Michael Moshe Nadav Natan Nati Nir Nitzan Niv Noam Ofek Ofer Ohad Omer Omri Or Oren Ori Ovadia Raanan Rafi Ram Ran Raz Reuven Roi Ron Ronen Rotem Roy Sagi Sahar Saar Shachar Shahar Shai Shaked Shaul Shay Shimon Shlomi Shmuel Shon Shoval Stav Tal Tamir Tomer Tsahi Tzvi Uri Uriel Yaakov Yair Yakir Yam Yaniv Yaron Yehuda Yigal Yitzhak Yoav Yogev Yoni Yoram Yossi Yotam Yuval Zion Ziv Zohar`),
    last: w(`
      Abutbul Adler Alon Amar Amsalem Amir Ashkenazi Avital Avraham Azoulay Azulai Barak Baruch Ben-Ami Ben-David Ben-Haim Berger Berkovich Biton Blum Bronstein Buzaglo Carmi Cohen Dahan Danino David Dayan Deri Dror Edri Eliyahu Elbaz Feldman Fishman Fridman Gabay Gal Gazit Gerstein Glick Goldberg Golan Goldman Goldstein Green Gross Grossman Hadad Haim Harari Hazan Horowitz Kadosh Kahn Kaplan Katz Klein Koren Landau Lavi Lerner Levi Levin Levy Lieberman Malka Maman Mizrahi Nachum Navon Nissim Ohana Ohayon Oren Peled Peretz Pinto Porat Rabinovich Revivo Rosen Rosenberg Rosenthal Roth Rubin Sabag Sasson Segal Shalom Shamir Shapira Sharabi Sharon Shaked Shemesh Shitrit Shmueli Silber Sinai Stern Suissa Swisa Tal Toledano Turgeman Tzur Vaknin Weinberg Weiss Wolf Yaakobi Yadin Yehuda Yosef Zaken Zohar Zur`),
  },
}
