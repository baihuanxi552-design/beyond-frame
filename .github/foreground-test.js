// Synthetic masks exercise the fusion logic without storing a personal photo.
importScripts('../lib/opencv.js','../js/portrait.js')
self.cv.then(cv=>{
  self.cv=cv
  const w=120, h=100, region=cv.Mat.zeros(h,w,cv.CV_32F)
  const alpha=new Uint8Array(w*h), peak=new Uint8Array(w*h)
  function box(x,y,width,height,matte,person) {
    for (let j=y;j<y+height;j++) for (let i=x;i<x+width;i++) {
      const k=j*w+i
      alpha[k]=matte
      peak[k]=matte ? 255 : 0
      region.data32F[k]=person
    }
  }
  box(40,30,52,65,255,1)  // person
  box(25,17,15,27,255,0)  // held object missed by human segmentation
  box(28,20,6,6,90,0)     // lens missed by one matting scale
  box(35,32,3,7,0,0)      // open space by fingers
  box(92,40,28,28,255,0)  // attached background touching frame
  box(5,65,12,15,255,0)   // detached object
  combineForeground(alpha,region,peak)
  region.delete()
  const pixel=(x,y)=>alpha[y*w+x]
  function tightCrop(x) {
    const mask=new Uint8Array(w*h)
    for (let j=0;j<h;j++) mask.fill(255,j*w+x,j*w+x+51)
    const [,head,center,scale,top,angle]=frame(mask,w,h,false)
    return (head-w/2)*angle>0 && top<0 && Math.abs((head-center)*scale)<150
  }
  postMessage(pixel(41,45)===255 && pixel(26,18)===255 && pixel(30,22)===255 &&
    pixel(36,35)===0 && pixel(100,50)===0 && pixel(8,69)===0 && tightCrop(5) && tightCrop(64))
})
