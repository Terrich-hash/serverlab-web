export function attachLessonVideo({video,caption,play,alternate,direct,status}){
  let lesson, format="mp4", request=0, timer;
  const url=f=>"./lessons/media/"+lesson.id+"."+f;
  function setFormat(next){
    clearTimeout(timer);request++;format=next;
    video.pause();video.src=url(format);
    direct.href=url(format);direct.textContent="Open "+format.toUpperCase()+" directly ↗";
    alternate.textContent="Try "+(format==="mp4"?"WebM":"MP4");
    status.textContent="";
  }
  function fail(){
    clearTimeout(timer);
    status.textContent="This video couldn’t play here. Try the other format, open the file directly, or read the transcript below.";
  }
  async function start(){
    const id=++request;
    status.textContent="Loading video…";
    clearTimeout(timer);
    timer=setTimeout(()=>{if(id===request)fail();},8000);
    try{await video.play();}
    catch(error){if(id===request&&error?.name!=="AbortError")fail();}
  }
  video.addEventListener("playing",()=>{clearTimeout(timer);status.textContent="";play.textContent="Pause video";});
  video.addEventListener("pause",()=>{play.textContent="Play video";});
  video.addEventListener("ended",()=>{clearTimeout(timer);play.textContent="Replay video";});
  video.addEventListener("error",()=>{if(video.error)fail();});
  play.addEventListener("click",()=>{
    if(video.paused||video.ended){void start();}
    else {request++;clearTimeout(timer);status.textContent="";video.pause();}
  });
  alternate.addEventListener("click",()=>{if(lesson){setFormat(format==="mp4"?"webm":"mp4");void start();}});
  return next=>{
    lesson=next;
    video.poster=url("jpg");caption.src=url("vtt");
    video.setAttribute("aria-label",lesson.title+" lesson video");
    const mp4=video.canPlayType('video/mp4; codecs="avc1.640016, mp4a.40.2"');
    const webm=video.canPlayType('video/webm; codecs="vp9, opus"');
    setFormat(!mp4&&webm?"webm":"mp4");
    play.textContent="Play video";
  };
}
