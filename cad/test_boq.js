const assert=require("assert"),C=require("./cadcore.js");const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+" vs "+b);
let d=new C.Doc();d.layer("WALL",1);d.pline([[0,0],[4,0],[4,3],[0,3]],true);d.line([0,0],[3,4]);d.circle([9,9],1);d.arc([0,0],2,0,90);d.layer("T",2);d.text([0,0],1,"x");
const b=Object.fromEntries(d.boq().map(r=>[r.layer,r]));
near(b.WALL.area,12);near(b.WALL.length,14+5);near(b.WALL.circleArea,Math.PI);near(b.WALL.arcLength,Math.PI);assert(b.T.texts===1);console.log("boq ok");
