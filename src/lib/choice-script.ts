/**
 * (The text face and the headings' face are put on <html> here too: before, a face chosen in Settings
 * was saved but not applied again after a reload. The first run after the faces changed to Geist and
 * JetBrains Mono forgets an older choice once, so the new default is what you see.)
 *
 * Runs before first paint: puts the saved board colours, piece set and board
 * size on <html> so the page never flashes the defaults. Kept out of the
 * client-only prefs module so the server layout can import it.
 */
/**
 * The menu's narrow-or-full button, handled here and not in React, so that the first press works even
 * while the page is still loading its scripts (before, the first press was lost and a second was needed).
 * On a window 1180 pixels wide or more it switches the menu and remembers the choice. Under that the
 * menu is always narrow, and the button opens the full menu over the page until you press elsewhere,
 * press Escape or go to a page.
 */
const railScript = `;document.addEventListener("click",function(e){var d=document.documentElement,t=e.target,b=t&&t.closest&&t.closest("[data-rail-toggle]");if(!b){if(d.classList.contains("rail-peek")&&(!t.closest||!t.closest(".app-rail")||t.closest("a")))d.classList.remove("rail-peek");return}if(window.innerWidth<1120){d.classList.toggle("rail-peek");return}var a=document.querySelector(".app-rail"),v=a&&a.offsetWidth<120?"wide":"narrow";try{localStorage.setItem("choice:rail",v)}catch(x){}d.dataset.rail=v});document.addEventListener("keydown",function(e){if(e.key==="Escape")document.documentElement.classList.remove("rail-peek")});`;

const themeColorScript = `;(function(){var sync=function(){try{var c=getComputedStyle(document.documentElement).getPropertyValue("--paper").trim();if(!c)return;var m=document.querySelector('meta[name="theme-color"]:not([media])');if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m)}m.content=c}catch(x){}};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",sync,{once:true});else sync();if(window.matchMedia)window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",sync)})();`;

export const choiceScript = `try{if(localStorage.getItem("choice:fonts")!=="2"){localStorage.removeItem("choice:font");localStorage.removeItem("choice:headings");localStorage.setItem("choice:fonts","2")}["board","pieces","boardSize","notation","coordinates","rail","scale","tint","font","headings","experience"].forEach(function(k){var v=localStorage.getItem("choice:"+k);if(v)document.documentElement.dataset[k]=v});if(!document.documentElement.dataset.experience)document.documentElement.dataset.experience="learner";var px=localStorage.getItem("board:px");if(px)document.documentElement.style.setProperty("--board-user",px+"px");["light","dark"].forEach(function(k){var c=localStorage.getItem("board:own-"+k);if(c&&/^#[0-9a-fA-F]{6}$/.test(c))document.documentElement.style.setProperty("--board-own-"+k,c)})}catch(e){}` + railScript + themeColorScript;
