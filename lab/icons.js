'use strict';
const paths={
 home:'M3 11 10.5 4.6q1.5-1.3 3 0L21 11v8a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z',
 chat:'M21 11.2c0 5-4.1 8.5-9.2 8.5-1 0-2.4-.2-3.3-.6l-5.1 1.6 1.5-4.4A7.8 7.8 0 0 1 3 11.2c0-4.8 4-8.3 9-8.3s9 3.5 9 8.3z',
 heart:'M12 20.4C9 18 3 14 3 8.7c0-5.6 6.5-7.1 9-2.1 2.5-5 9-3.5 9 2.1 0 5.3-6 9.3-9 11.7z',
 me:'M4 12h.1m7.8 0h.1m7.8 0h.1',
 disc:'M3 4h15v16H3z M18 6c5 2 5 10 0 12 M7 15l6-6',
 library:'M3 7h4v13H3z M8 3h4v17H8z M13 6l4-1 4 14-4 1z',
 letter:'M2 6h20v13H2z M3 7l9 7 9-7',gift:'M3 9h18v4H3z M5 13v8h14v-8 M12 9v12 M12 9Q3 9 6 5q3-4 6 4 4-8 7-4 2 4-7 4',
 diary:'M5 3h14v18H5z M8 3v18 M11 8h5 M11 12h4',capsule:'M7 19a5 5 0 0 1-2-8l7-7a5 5 0 0 1 8 6l-8 9a5 5 0 0 1-5 0z M8 8l8 7',
 star:'M12 2l2.5 7 7.5 3-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-3z',calendar:'M3 5h18v16H3z M3 10h18 M7 3v4 M17 3v4',person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21q0-7 8-7t8 7'};
function icon(name){return '<svg class="icon '+name+'" viewBox="0 0 24 24" aria-hidden="true"><path '+(name==='me'?'style="stroke-width:3.5" ':'')+'d="'+(paths[name]||paths.star)+'"/></svg>'}
