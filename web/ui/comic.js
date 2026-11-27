(() => {
 'use strict';
 function frame(root){
  if(!root)return;
  for(const panel of root.querySelectorAll('.overview-panel,.radar-panel,.insights-panel,.augment-lab,.report-hero,.public-lab')){
   if(panel.parentElement.classList.contains('comic-shell'))continue;
   const shell=document.createElement('div');shell.className='comic-shell';
   if(panel.matches('.insights-panel'))shell.classList.add('comic-shell-wide');
   if(panel.matches('.radar-panel'))shell.classList.add('comic-shell-radar');
   panel.before(shell);shell.append(panel);
  }
 }
 window.ComicUI={frame};
})();
