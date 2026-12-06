export function getLesson(lessons,id){
  return lessons.find(lesson=>lesson.id===id) || lessons[0];
}
export function lessonHref(id){
  return "./learn.html?"+new URLSearchParams({topic:id});
}
export function quickHint(lesson,index){
  const concept=lesson.concepts[index];
  if(!concept)return null;
  return {title:concept[0],text:concept[1],example:concept[2]};
}
