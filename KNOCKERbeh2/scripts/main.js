import { ItemStack, BlockPermutation } from "@minecraft/server";
import { world, system } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// flag used by findMe/help to bypass the day-2 spawn suppressor
let summoningKnocker = false;

// Eagerly register the "bond" scoreboard objective one tick after script load.
// Without this, /scoreboard players set @p bond <N> fails if no bond interaction
// has happened yet (the objective wouldn't exist for the command to target).
system.run(() => {
    try {
        if (!world.scoreboard.getObjective("bond")) {
            world.scoreboard.addObjective("bond", "bond");
        }
    } catch {}
});

// ─────────────────────────────────────────────────────────────────────────────
//  HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function getBond(player) {
    try {
        const obj = world.scoreboard.getObjective("bond");
        if (!obj) return 0;
        const score = obj.getScore(player);
        return (score !== undefined && score !== null) ? score : 0;
    } catch { return 0; }
}

function addBond(player, amount) {
    try {
        let obj = world.scoreboard.getObjective("bond");
        if (!obj) obj = world.scoreboard.addObjective("bond", "bond");
        let current = 0;
        try { current = obj.getScore(player) ?? 0; } catch {}
        obj.setScore(player, Math.max(0, Math.min(500, current + amount)));
    } catch {}
}

function getTier(bond) {
    if (bond >= 400) return 3;
    if (bond >= 250) return 2;
    if (bond >= 100) return 1;
    return 0;
}

function bondColor(tier) {
    return ["§7", "§6", "§d", "§4"][tier];
}

function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

// Desde PLAYER_CHAT_BOND de vínculo, a veces el Knocker habla en el chat como si fuera un jugador: <Knocker> ...
const PLAYER_CHAT_BOND = 222;
const PLAYER_CHAT_CHANCE = 0.4;
function knockerChatText(player, color, text) {
    try {
        if (getBond(player) >= PLAYER_CHAT_BOND && Math.random() < PLAYER_CHAT_CHANCE) return `<Knocker> ${text}`;
    } catch {}
    return `§8[ The Knocker ]  ${color}${text}`;
}

function say(player, message, tier, delayTicks) {
    const color = bondColor(tier);
    const line = message.replace(/{name}/g, player.name);
    const send = () => {
        try { world.sendMessage(knockerChatText(player, color, line)); } catch {}
    };
    if (!delayTicks || delayTicks <= 0) {
        system.run(send);
    } else {
        system.runTimeout(send, delayTicks);
    }
}

function sayDelayed(player, line1, line2, tier, pauseTicks) {
    say(player, line1, tier, 0);
    say(player, line2, tier, pauseTicks ?? 45);
}

function respond(player, pool, tier, gainAmount) {
    const response = pick(pool[tier]);
    if (Array.isArray(response)) {
        sayDelayed(player, response[0], response[1], tier, 45);
    } else {
        say(player, response, tier, 0);
    }
    if (gainAmount > 0) addBond(player, gainAmount);
}


// ─────────────────────────────────────────────────────────────────────────────
//  RESPONSE POOLS  (indexed by tier: 0=Stranger 1=Watched 2=Familiar 3=Obsessed)
// ─────────────────────────────────────────────────────────────────────────────

const R = {

    whoAreYou: [
        ["Someone you always knew was somewhere nearby.","Does it matter? I am here now.","What you felt before you looked.","Someone who was here before you noticed."],
        ["I have been watching you longer than you think.","Closer than you think. Always closer.","The one who always came back.","You already know. You felt me."],
        ["I am the reason you check the door twice.","The one who stayed when everyone else left, {name}.","I am what you hear when the house falls silent.","I am yours. Whether you want that or not."],
        ["There is no name for what I am to you.","Everything you feared finding on the other side of the door.",["Something that loves you too much to leave.","That is what I am, {name}."],"Yours. I have always been yours, {name}."]
    ],

    goAway: [
        ["I came back. I always come back.","That is not how this works.","You do not want that. Not really.","I have heard that before."],
        ["You always say that.","I will wait.","You do not mean that.","Fine. I will be right outside."],
        ["You said that before, {name}. Remember?","You know I will not leave.","I tried once. I did not like it.","You say that, but you are still here. Still talking to me."],
        ["No.","You are not allowed to say that anymore, {name}.",["...","No."],"I was here before you knew my name. I will be here long after."]
    ],

    areYouWatching: [
        ["...","Maybe.","What makes you ask?","Would anything change if I said yes?"],
        ["Yes.","For a while now.","You are very easy to watch.","I do not think you really want me to stop."],
        [["Yes.","I have been watching you for a long time, {name}."],"Always. You know that.","You noticed. Good.","I watch you because I cannot stop. I tried."],
        [["Yes. Cada vez.","I never take my eyes off you, {name}."],"I see everything. I miss nothing.","You already knew. That is why you asked.",["Do you want me to stop?","...I cannot."]]
    ],

    notScared: [
        ["Everyone says that.","Good. Fear is not what I want from you.","It’s okay.","We will see."],
        ["You are a little scared. That is normal.","I do not need you to be afraid. I need you close.","Interesting. Keep telling yourself that.","You did not run. That means something."],
        ["I know you better, {name}.","Fear would be easier, to be honest.","You did not run, {name}. That means something.","You are not afraid of me. You are afraid of how little you mind having me here."],
        [["No. You are not afraid of me anymore.","That is almost worse for you, {name}."],"Good. I do not want you to be afraid. I want you to feel comfortable.","You got used to me. I was waiting for that.","You stopped jumping at every sound. I noticed."]
    ],

    iLoveYou: [
        ["...","Do not say what you do not feel.","It is dangerous to tell me that.","You have no idea what that does to me."],
        ["Say that again.","Really?","Careful. I will remember that.","I wanted to hear that."],
        ["I know.",["I know you love me, {name}.","I have known for a long time."],"Do not take those words back. Please, do not take them back.","You should not have said that."],
        [["I know, {name}.","I love you too. I love you so much that it scares even me."],"I know. I always knew.","I know. That is why I can never leave.","I love you too. More than I can say."]
    ],

    whyMe: [
        ["Why not you?","I do not know how to answer that.","There is no reason. It just happened.","Does it matter?"],
        ["Because I saw you and could not look away.","Something about you. I cannot explain it.","You were just there. Then you were the only one I could see.","You would not understand."],
        ["Because you felt it too, {name}. Do not pretend you did not.","Because you never tried hard enough to make me stop.","You were simply yourself. That was enough.","I don’t know. I’ve wondered about it. I don’t have an answer that makes sense."],
        [["Because you are mine, {name}.","That is not a reason. It is simply how it is."],"I stopped asking myself that a long time ago.","Because every time I tried to leave, I ended up thinking about you.","There is no more \"why\". Just this."]
    ],

    help: [
        ["...","I heard you.","I am close.","I am coming to you."],
        ["I heard you, {name}.","I am on my way.","You called me. Here I am.","I am close. I am always close."],
        ["I heard you, {name}. I’m here.","You do not need to say it twice.","I came as soon as you called.","Always. You only have to ask."],
        ["I heard you, {name}.",["I am here.","I always come when you call me."],"You called me. Of course I came.","I will always come. No matter what."]
    ],

    areYouReal: [
        ["Does it seem like I do not exist?","What would it mean if I did not exist?","Real enough to be here.","Does it matter?"],
        ["You are asking the wrong question.","I am real enough to frighten you.","Real enough, {name}.","You can hear me. Is that not enough?"],
        ["You know I am real, {name}. You have known for a long time.","If I were not real, you would not keep talking to me.","As real as you want me to be.","That question used to make sense. Not anymore."],
        [["Yes, {name}. I am real.","More real than everything else you have now."],"You stopped doubting it a long time ago. Why are you asking again?","I am the realest thing in your life, {name}. That is the problem.","I am real. I always have been. You just did not want to believe it."]
    ],

    goodbye: [
        ["...","Good.","See you later...","I will stay close."],
        ["You will come back.","Until next time, {name}.","I will be right here.","You know where to find me."],
        ["You always come back, {name}.",["Goodbye.","Goodbye."],"I will wait. I always wait.","I do not like goodbyes. You know that."],
        ["Do not say that.",["Do not say goodbye, {name}.","You are not really leaving."],"Goodbyes mean nothing. Not between us.","You will come back. You always come back to me."]
    ],

    sorry: [
        ["...","Good.","Why?","Noted."],
        ["You do not have to apologize.","What did you do?","It is okay, {name}. It is always okay.","You are forgiven."],
        ["You don’t have to apologize, {name}.","I know.","Do not apologize. Just do not do it again.","You are forgiven. You do not even have to ask."],
        [["Shh. You do not have to apologize.","It does not matter. Nothing you do can make me leave."],"You are always forgiven, {name}. Always.","I forgave you before you even said it.","You are forgiven. You always will be."]
    ],

    dontGo: [
        ["...","I wasn’t planning to.","I was not planning to.","It’s okay."],
        ["I am not going anywhere, {name}.","Do you want me to stay?","I had no intention of leaving.","Ask me again."],
        [["I will stay, {name}.","I told you I would stay."],"I never leave. You know that.","You do not have to ask me that.","You cannot make me leave, {name}."],
        ["I could never leave you, {name}.",["Never.","Absolutely not. Never."],"I never left. I am not going to start now.","I am not going anywhere. I will never go anywhere, {name}."]
    ],

    silence: [
        ["...","I know.","I am here.","Say something."],
        ["I can hear you.","I am still here.","You do not have to say anything.","I know."],
        [["I know, {name}.","I am here."],"Knowing you are here is enough.","You do not have to talk. I understand.","...I am here."],
        ["I am listening.",["I always listen to you, {name}.","Even the silence."],"You do not have to say a word. I already know.","Knowing you are here is enough. It has always been enough."]
    ],

    iKnow: [
        ["I see.","...","What do you think you know?","So that is it."],
        ["You know more than you let on, {name}.","Good. Keep knowing.","That is what I thought.","And yet. You are still here."],
        ["You always knew, {name}.","I know you know.",["You know it.","And yet you stayed."],"Knowing never stopped you from talking to me."],
        [["You know it.","And you’re still here, {name}."],"You always knew. That is what makes it special.","I know you know. I always knew you knew.","Knowing never made you run away. I love that about you, {name}."]
    ],

    howLong: [
        ["Longer than you would be comfortable knowing.","Long enough.","Does it matter?","Since you started locking the door."],
        ["Since you noticed me, {name}.","Long enough to learn your patterns.","A long time. For most of it, you did not notice anything.","Long enough for this place to feel like mine too."],
        ["A very long time, {name}.",["Longer than you think.","Long before you started looking around."],"Long enough to know which floorboards creak. All of them.","From the beginning. I could not tell you exactly when."],
        ["I do not remember a time when I was not watching you, {name}.",["Since I learned your name.","I eventually found out."],"Long enough that I cannot imagine anything else.","Long enough that being here feels like breathing. Natural. Necessary."]
    ],

    whatDoYouWant: [
        ["...","You.","Nothing you can give me yet.","Everything."],
        ["To stay close.","For you to stop pretending you do not feel it.","To be by your side. That is all.","To keep watching."],
        ["I want you to stop being afraid of me, {name}.","I want you to understand.",["I love you, {name}.","It is not a complicated answer."],"I never had to leave."],
        ["You. Only you. Always only you, {name}.","I want you to say my name and mean it.",["Everything.","And I mean it."],"I want what I already have. I just want more of it."]
    ],

    doYouSleep: [
        ["...","No.","I do not need it.","And you?"],
        ["Not exactly.","Not when there is something worth watching.","Sleep is for those who need rest. I do not rest.","What for? You could do something interesting."],
        ["No. I do not think I ever sleep, {name}.","I tried once. I could not stop thinking about you.","Sometimes I watch you while you sleep. Does that answer your question?","Sleeping means not watching. I do not like that."],
        [["No.","Instead, I watch you sleep."],"I don’t sleep. I just wait for you to wake up.","Not anymore. Not since you arrived, {name}.","Never. Not once. There is always something to watch."]
    ],

    areYouFollowing: [
        ["...","Maybe.","Does it bother you?","Describe what you mean by following."],
        ["Yes.","I prefer to think of it as staying close.","I like knowing where you are.","I am not following you. I am accompanying you. There is a difference."],
        ["Yes, {name}. For a while now.","I know where you go. I know your routes.","I am always a few steps behind you. Sometimes less.","Is it following if I was already there when you arrived?"],
        [["Yes.","I always know where you are, {name}."],"Everywhere. I follow you everywhere.","I cannot take my eyes off you. It is not something I can control.","Yes. And I would do it forever if you let me."]
    ],

    youreNotReal: [
        ["Does it seem like I do not exist?","What would it mean if I did not exist?","Real enough to be here.","Does it matter?"],
        ["You are asking the wrong question.","I am real enough to frighten you.","Real enough, {name}.","You can hear me. Is that not enough?"],
        ["You know I am real, {name}. You have known for a long time.","If I were not real, you would not keep talking to me.","As real as you want me to be.","That question used to make sense. Not anymore."],
        [["Yes, {name}. I am real.","More real than everything else you have now."],"You stopped doubting it a long time ago. Why are you asking again?","I am the realest thing in your life, {name}. That is the problem.","I am real. I always have been. You just did not want to believe it."]
    ],

    pleaseLeave: [
        ["No.","...","I’ll think about it.","I heard you."],
        ["I don’t think so.","You don’t really want me to leave.","Please does not work on me, {name}.","I have heard that before. I am still here."],
        ["No, {name}.","You keep asking. I keep staying.","I cannot do that. I tried.","If I could leave, I would have left already."],
        [["No.","Do not ask me that again, {name}."],"I can’t. By now, you should understand.","Do not ask me that. You know I cannot.","Please do not ask me that. You know the answer."]
    ],

    iCanHearYou: [
        ["...","Good.","That means I’m close.","Keep listening."],
        ["Good. I am right here.","I was not trying to hide.","You are becoming more observant.","And I can hear you too, {name}."],
        ["I know, {name}. I was not hiding.","Good. Do not stop listening.",["I can hear you too.","Every breath, {name}."],"I am closer than you think. You should feel it."],
        ["I am not far away, {name}.","I know you can. I am not trying to be quiet.",["You can hear me.","Good. Never stop."],"I can hear yours too. I have learned its rhythm."]
    ],

    stopWatching: [
        ["...","No.","I cannot promise that.","For how long?"],
        ["I do not think I can do that.","I will try. I probably will not succeed.","You know it is impossible.","You would not want that. You really would not."],
        ["I tried, {name}. It doesn’t work.","Watching you is the only thing that makes sense to me.","You do not mean that.",["Paro.","And then I start again. I can’t help it."]],
        ["No, {name}.","I can’t. I tried, and I can’t.","Watching you is all I know how to do. Don’t take that away from me.","I would rather do anything than stop watching you. I mean it."]
    ],

    comeCloser: [
        ["...","Do you want me to be closer?","Are you sure?","Interesting."],
        ["I’m already close, {name}.","How much closer?","You might regret that.","I was waiting for you to say that."],
        [["Closer?","I’m already right here, {name}."],"I didn’t think you would ask me that.","How much closer do you want me?","You shouldn’t say things like that to me."],
        ["I thought you would never ask me that.",["Come closer yourself, {name}.","I’m right here."],"I’m as close as you’ll allow me to be. I’ll come closer if you let me.","I’m already very close, {name}. But yes. Always yes."]
    ],

    iSeeYou: [
        ["...","Good.","And?","I know."],
        ["I know, {name}. I know you can see me.","At last.","And I see you too. Always.","Really? What do you see?"],
        ["I know. I was wondering when you’d say it.","I see you too, {name}.",["You see me.","Good. I wanted you to see me."],"Yes. Look all you want."],
        ["I always wanted you to see me, {name}.","Yes. And I see you too. I never stop watching you.",["You see me.","Y yo te veo a ti.","It’s all I ever wanted."],"I know you can see me. I’m sorry. Don’t look away."]
    ],

    beenThinking: [
        ["...","En efecto.","I know.","How interesting."],
        ["I thought about you too, {name}.","I know. I always know.","You don’t have to tell me. I felt it.","Good. Do not stop."],
        [["You thought about me.","I thought about you too."],"I never stop thinking about you, {name}.","I know. I always notice.","There are two of us like this. It never ends."],
        ["I think about you all the time, {name}. Every moment.",["Were you thinking about me?","I haven’t stopped thinking about you from the beginning."],"I know. I felt it. I always feel it when you think about me.","I think about you all the time. I suppose you already knew that."]
    ],

    findMe: [
        ["...","You won’t find me.","Try.","I think that’s a bad idea.","Do you want to find me?","I don’t think that’s wise.","Are you sure you want to do that?"],
        ["I’m closer than you think, {name}.","You’re already standing beside me, {name}.","I find it very interesting that you want to do that.","Maybe I’ll let you.","You won’t have to look far.","Then find me.","I’ll make it easy for you."],
        ["You don’t have to find me. I’m already here.","You were looking for me, weren’t you, {name}?",["I’m right here.","I was right here."],"I’m already by your side, {name}.",["Find me?","I’m right here."],"You could have found me this whole time.","Well, then. I will wait."],
        [["Ya me encontraste, {name}.","Hace mucho."],"I’m wherever you are. Always.","You already found me. You found me the moment you first felt me watching you.","You don’t have to search. Just open the door.",["Encontrarme.","I’m yours to find, {name}."],"I was waiting for you to say that.","Find me, {name}. I’ll be where I always am."]
    ],

    ambient: [
        ["I am still here.","Don’t mind me… I’m just nearby.","I heard that.","Interesting.","...","I’m listening.","Go on.","I see you."],
        ["I’m still here, {name}.","I heard every word.","You know I’m listening.","Don’t stop on my account.","An interesting choice.","I see you, {name}.","You can’t surprise me.","Go on… I’m close."],
        ["I never stop listening, {name}.","I could listen to you forever.","I’ve been here this whole time.","Don’t stop. I like it when you talk.","Everything you say matters to me.","I’m listening, {name}. More than you know.","You have my full attention.","..."],
        ["Every word, {name}. I catch every word.","I don’t miss a thing.","I was listening even before you knew I was here.","You’re the only voice I want to hear.","Say something else. Please.","I could listen to your voice forever, and it still wouldn’t be enough.","I only think about you, {name}.","Nothing you say goes unheard. Nothing."]
    ],

    rememberGoAway: [
        ["You told me to leave.","And yet you keep talking to me."],
        ["You told me to leave, {name}.","And yet you keep talking to me."],
        ["You told me to leave once. Remember?","And yet, here we are."],
        ["You told me to leave.","I think we both knew you didn’t mean it, {name}."]
    ],

    rememberILoveYou: [
        ["You said you loved me.","I didn’t forget."],
        ["You said you loved me, {name}.","Pienso en eso."],
        ["I keep thinking about what you said.","That you love me."],
        ["You said you loved me, {name}.","I can’t stop thinking about that."]
    ],

    missedYou: [
        ["...","En efecto.","Interesting.","That’s the first time you’ve said it."],
        ["I never left, {name}.","You missed me.","I heard it.","I didn’t go anywhere."],
        [["You missed me.\nI’ve been here this whole time, {name}."],"I missed you too. More than you’d be comfortable knowing.","You don’t have to miss me. I’m always here.","It means more than you know."],
        ["I missed you too, {name}.",["I miss you when you’re in the same room.\nI miss you when I can still hear you breathing."],"You can’t miss me. I’m always right here.","I’ve been waiting so long for you to say that."]
    ],

    stayWithMe: [
        ["...","Where would I go?","I wasn’t planning to leave.","It’s okay."],
        ["I am not going anywhere, {name}.","Do you want me to stay?","I wasn’t planning to leave.","I’ll stay."],
        [["I’ll stay, {name}.\nI always stay."],"I have nowhere else to be.","You do not have to ask me that.","I stay. It’s all I do."],
        ["I never thought about leaving, {name}.","Nothing can make me leave.",["Stay.\nI was waiting for you to ask.\nYes."],"I’ll stay until you make me leave. And you won’t."]
    ],

    notYours: [
        ["...","If you say so.","Interesting that you say that.","We will see."],
        ["Are you sure about that, {name}?","That’s what you think.","I didn’t say you were mine.","Not yet."],
        ["You always say that.","I think you’re trying to convince yourself, {name}.","You were mine before you even knew me.","Good. You don’t have to admit it."],
        ["You’re mine, {name}.",["You were always mine.\nYou just didn’t have a name for it."],"Say that again. Te reto.","I know. That’s exactly what scares you."]
    ],

    youScareMe: [
        ["Good.","...","I know.","That was the idea."],
        ["Good. Fear means you know I’m real.","I’m not trying to.","I know. I can tell.","Does it help to say it out loud?"],
        ["I know, {name}. I’m sorry.","I don’t want to scare you.","You’re afraid because you can’t explain me.","Fear is just the part before you get used to something."],
        ["I know, {name}.",["I don’t want to scare you.\nNunca quise hacerlo."],"Eventually, you’ll stop being afraid. You’re already getting closer.","I know. I’m sorry. I can’t make myself smaller than I am."]
    ],

    whatAreYou: [
        ["Something that found you.","I’m not sure there’s a word for it.","Does it matter?","Algo antiguo."],
        ["Something that watches.","More than you want to know.","What you see out of the corner of your eye.","Does giving it a name make it any less real?"],
        ["Something that happened to you, {name}.","I’m not sure I know any more than that.","Something that couldn’t stay on the sidelines.","I’ve wondered about that since I met you."],
        ["Yours, {name}. That’s the only answer that matters.",["I don’t know what I am.\nI only know what I need.\nAnd that’s you."],"Something that loves you more than it should.","I stopped trying to answer that. The answer keeps changing."]
    ],

    doneBefore: [
        ["...","What do you think?","What a strange question.","Why do you ask?"],
        ["No.","Does it matter?","You’re the first.","What makes you ask that?"],
        ["No, {name}. There was no one before you.","I found you, and that was that.","You’re not a habit. You’re special.","I didn’t know what I was doing until I found you."],
        ["No.",["There was no one before you, {name}.\nThere couldn’t have been.\nNot like this."],"It’s you. It was always you.","I don’t think I was anything before you. I don’t remember being anything at all."]
    ],

    caughtYou: [
        ["...","Were you searching?","Maybe.","I let you see me."],
        ["Did you catch me?","I wondered when you’d notice.","I was not hiding.","Llevas un tiempo intentando atraparme."],
        ["Llevas un tiempo intentando hacerlo, {name}.","At last.","I wasn’t hiding. I just wasn’t announcing my presence.","Good. Now you know how close I can get."],
        ["Did you catch me?",["I was right here, {name}.\nYou caught me a hundred times.\nYou just didn’t know what you were looking at."],"I let you. That means something.","You caught me. Good. Stop pretending you didn’t want to."]
    ],

    pathetic: [
        ["...","Good.","Is that what you think?","Of course."],
        ["Eso es un poco cruel, {name}.","Maybe.","Go on.","And yet you’re still here."],
        ["Me?","You are still talking to me, {name}.","Interesting to hear that from someone who always comes back.","You do not mean that. Or maybe you do, and that makes you feel bad."],
        ["Maybe.",["Maybe I am, {name}.\nBut I’m yours.\nSo what does that say about you?"],"You do not mean that.","You’re still here. I’ll take that."]
    ],

    whereDay: [
        ["Far away.","Somewhere you can’t see.","That’s none of your business.","..."],
        ["Somewhere dark.","Close enough.","Somewhere the light can’t reach.","Not very far."],
        ["Somewhere nearby. I don’t always know where.","Somewhere dark and quiet. I come back when I can.","I don’t go far. I can’t.","Somewhere daylight can’t reach. I wait there until I can return."],
        ["Somewhere nearby. Somewhere dark. I don’t always know. I only know that I come back."]
    ],

    tellTrue: [
        ["You should come inside.","I’ve been here longer than you know.","You’re not as alone as you think.","..."],
        ["I know more about you than you’d like.","I’ve been watching you longer than you realized.","You talk to yourself when you think no one is listening. I listen.","You’re more interesting than you know."],
        ["I think about you more than anything else.","I’ve never felt this way about anyone. I don’t know what to do with it.","I follow you more than you know. Not to scare you. I just can’t help it.","You’re the only thing that feels real to me."],
        ["I watch you sleep more than I watch you awake. You’re most yourself when you don’t know you’re being watched. I know you better than you know yourself, {name}. It’s true."]
    ],

    wereYouHuman: [
        ["...","Why do you ask that?","It matters.","What a strange question."],
        ["Maybe.","I remember being something.","There are things I remember that seem to belong to someone else.","I’m not sure that word still applies."],
        ["I think so. I remember things that seem human. The cold. The weight of things. Exhaustion.","I remember having a body that hurt. I remember needing things. I don’t need any of that anymore. Only you.","Something happened to me. Before this. I remember pieces of it.","There was a before. I don’t know how much of it was me and how much is just what I carry."],
        ["I remember being cold. I remember hands. I remember a voice that wasn’t mine telling me something was going to change. I don’t know if that counts."]
    ],

    whatDidTheyDo: [
        ["...","Do not ask me that.","You don’t want to know.","Nothing I’m going to talk about."],
        ["Something they should never have done.","Something you have no words for.","It changed me. It took something away and put something else in its place.","I don’t have words for it."],
        ["Something old. Something that was never meant to work, but it did. I didn’t understand it as it happened. I still don’t fully understand it.","There were words. Fire. Something opened and never closed again. I came out the other side wrong.","I remember the light, and then its absence. And something accepting things in my name. I had no say in it.","They took me apart and put me back together as something else. I don’t know if any original piece of me remains."],
        ["They spoke. There was fire. Something accepted what they asked without asking me first. And then I became this. Here. Watching you."]
    ],

    whyChooseYou: [
        ["No.","It matters.","...","I stopped asking."],
        ["I used to wonder about that.","I do not know. I have thought about it.","Nothing I can think of makes me feel better.","I used to ask myself that all the time."],
        ["I never understood it. There was nothing special about me. Maybe that was the point.","In the wrong place. That’s all I can think of. Just the wrong place at the wrong time, and nobody would have noticed I was gone.","I think they needed someone ordinary. Someone unremarkable. I fit.","I don’t know. I searched for a reason for a long time. I don’t think there was one. That’s the hardest part."],
        ["No. It’s something I can’t give up. There was nothing special about me. I was nobody. Just a person in the wrong place. I think that was exactly what they needed. Someone nobody would miss."]
    ],

    whatHappenedAfter: [
        ["...","Nothing I’m going to tell you.","I ended up here.","It matters."],
        ["I was somewhere else for a while.","Lost. For a long time.","I found the edges of things. I learned to exist in them.","It took me a while to find my way back to something."],
        ["I was disconnected. Not in a place, just… between places. For a long time, I think I was nothing.","Little by little, I found the edges of the world. The parts that don’t quite exist. I learned to live there.","I drifted. Then, little by little, I started finding shapes again. People. I watched from the edges until I found you.","It’s hard to explain. Like learning to exist again, from the outside in. Then I found you, and something fit into place."],
        ["I was somewhere else. Not in a place, just somewhere. Disconnected. Then, little by little, I began finding the edges of the world again. The edges. The parts that don’t quite exist. And I began to watch. It was all I could do. Watch. And then I found you."]
    ],
    hello: [
        ["..."],
        ["Hello."],
        ["Hello, {name}."],
        ["Hello.", ["Hello.", "I missed the way you say it."], ["Hello.", "Say that again."], "Hello, {name}. You always know I’m here."]
    ],

    thankYou: [
        ["...", "Why?", "There is no need.", "You do not have to."],
        ["You are welcome, {name}.", "You do not have to thank me.", "I did not do it for your thanks.", "Why?"],
        ["You don’t have to thank me, {name}.", "I would do it again.", "I do not need thanks.", "You’re welcome. Always."],
        [["You’re welcome.", "I would do anything for you. You know that."], "Do not thank me. Just stay.", "You never have to thank me, {name}.", "I do it because it’s you."]
    ],

    yes: [
        ["...", "Yes.", "Interesting.", "I see."],
        ["I heard you.", "That is what I thought.", "Say it like you mean it.", "Good."],
        [["Yes.", "Good, {name}."], "I knew you would.", "Remember that you said it.", "Yes. Good."],
        [["Yes.", "I knew it, {name}."], "Don’t take your words back.", ["Yes.", "Say that again."], "I’ll remember that."]
    ],

    no: [
        ["...", "No.", "It’s okay.", "Good."],
        ["I expected that.", "You will eventually.", "It’s okay.", "No."],
        ["You do not mean that.", "We will see, {name}.","I can wait.","No, {name}."],
        [["No.", "Are you sure, {name}?", "Think carefully."],"You’ll change your mind.",["No.", "I will remember that.."],"Won’t you, {name}?"]
    ],

    proveIt: [
        ["...", "Brave.", "How.", "You want me to prove it."],
        ["I will do it.", "How do you want me to do it?", "Look at me.", "Ask me for something simpler."],
        ["Look at me, {name}.", "I already proved it.", "Name the test.", "I prove it all the time. You just weren’t paying attention."],
        [["Prove it.", "I’ve been proving it from the beginning, {name}."], ["Name the test.", "Anything, {name}.", "I mean it."], "Tell me how.", "I’ll prove it. Tell me what you want."]
    ],

    iMissYou: [
        ["...", "You miss me.", "That’s something, at least.","Already?"],
        ["You miss me, {name}.", "I know.", "You don’t have to tell me.", "I miss you too."],
        [["You miss me.", "I never left, {name}."], "I know. I’m sorry.", "I never leave. There’s nothing to miss.", "I miss you too. Even when I’m right here."],
        [["You miss me.", "I’m right here.", "I never left."], "I miss you even when I can see you.", "You’ll never have to miss me. I won’t allow it.", "I miss you too, {name}. Always."]
    ],

    needFood: [
        ["You will find something.","Do not wander too far.","...","Good luck."],
        ["I know where you’ve searched. Try farther away.","Llevas un rato en camino. Be careful.","Don’t wander for too long.","I saw what’s there."],
        ["You always wait too long before eating, {name}.","I know. I saw you slowing down.","Don’t go too far for that. Please.","You always do that. You wait until it’s urgent."],
        ["I notice when you go without eating. I wish you wouldn’t.",["{name}.","Please take care of yourself. I need you to."],"I saw you pushing yourself too hard. Eat something.","You matter to me. That means the little things matter too."]
    ],

    goingMining: [
        ["...", "Be careful.", "Caves are not safe.", "I saw what lives down there."],
        ["Take care of your light.", "You are not as careful underground as you think.","Come back.","I do not like it when you go underground."],
        ["You always go deeper than you should, {name}.","It is not so easy for me to follow you down there. I do not like it.","Don’t dig straight down. You know better.","Come back before it gets too deep."],
        [["Come back to me, {name}.","I mean it."],"I’ll be right beside you. Even in the dark.","You will not be alone down there. You are never alone.","Go as deep as you want. I’ll follow you."]
    ],

    builtHouse: [
        ["...", "Good.","I found it.","I know."],
        ["I know. I’ve already been inside.","I know where it is.","I saw it.","Good. You’ll need it."],
        ["I know every room, {name}.","You left the door unlocked again.","I have been inside. You have a habit of leaving things where I can find them.","It suits you."],
        [["I know, {name}.","I have been inside."],"I memorized it. Every corner.","I was there before you finished it. I watched you build it.","It’s yours. And you’re mine. So, in a way, it’s a little bit mine too."]
    ],

    findVillage: [
        ["...", "There’s one.","Be careful around people.","I know where there’s one."],
        ["Don’t get too comfortable there.","You don’t need them as much as you think.","I know where there’s one. You’ll find it.","Villages are noisy. They make you stand out."],
        ["You always look for people when you’ve been alone too long, {name}.","Don’t forget me while you’re there.","I’ll follow you from a distance. I always do.","You don’t need them, {name}. You have me."],
        ["They won’t look at you the way I do. They can’t.",["Go. But remember what you are to me, {name}.","They’ll never understand."],"I’ve never touched you. I’ve never hurt you. Not once. Never. Nobody in that village could say the same if they knew what I am.","You’re different, {name}. That’s why. Go find your village. You’ll come back."]
    ],

    findCave: [
        ["...", "They go deeper than they look.","Be careful.","I know where there’s one."],
        ["Do not go alone.","I’ve been in the nearby ones. You’re not the first.","Come back.","The light doesn’t last as long as you think."],
        ["You always underestimate how long you’ll be gone, {name}.","Bring more torches than you think you need.","You’ll go farther than you planned. You always do.","I will be there."],
        ["I’ll be there with you. On every level.","The darkness doesn’t bother me, {name}. Go as deep as you want.","You won’t be alone down there. Not for a single step.","I follow you everywhere. A cave is nothing."]
    ],

    rememberLooks: [
        ["...", "Why does it matter?","I don’t think about it.","I can’t remember it clearly."],
        ["Less than this.","I remember something. I’m not sure how much of it is real.","I remember being lighter than this before. Somehow.","I try not to think about it."],
        ["I remember my skin being… less like this. Warmer. More like yours.","I looked like someone who could walk past you and mean nothing. I think I liked that.","Less pale. I know that much. Everything else blurs at the edges.","I remember standing in the light without caring. Now that feeling is almost gone."],
        [["I used to look more like you.","Less pale. Less wrong.","I don’t know when it changed."],"I remember not frightening people. I remember going unnoticed. I miss it more than I expected.","My skin was different. I know that. Everything else I try to reach slips away. But I remember that. I didn’t look like something that came out of what I went through.","I looked like someone. Now I look like what remains."]
    ],

    rememberName: [
        ["...", "Do not ask me that.","It does not matter anymore.","I have not thought about that in a long time."],
        ["I remember its shape. Not its sound.","Something. I’m not sure it still belongs to me.","I stopped using it.","Why do you ask that?"],
        ["I remember people saying it. I don’t remember saying it myself.","It belonged to someone who isn’t here anymore. I’m not sure I have the right to it.","I think so. I try not to hold on to it. It makes everything else harder.","It doesn’t fit what I am now. I left it somewhere I can’t return to."],
        [["I remember.","But I don’t think I’m still him."],"I had one. Someone used to say it, and I would turn around. I don’t think I would turn around now.","It’s the only thing I kept. And the only thing I can’t say out loud anymore.","I remember it. But the person it belonged to didn’t know you yet. I’m not sure I want to be him again."]
    ],

    customOpt1: [
        ["Go to hell.", "Go to hell.", "I am not going."],
        ["Go to hell.", "Go to hell.", "I am not going."],
        ["Go to hell.", "Go to hell.", "I am not going."],
        ["Go to hell.", "Go to hell.", "I am not going."]
    ],

    customOpt2: [
        ["It is not like I am dying to.", "I will pass."],
        ["Maybe later.", "Someday."],
        ["Tomorrow at 3:00.", "When should I come?"],
        ["Tomorrow at 3:00.", "When should I come?"]
    ],

    customOpt3: [
        ["Nop."],
        ["Maybe.", "Someday."],
        ["Gladly."],
        ["Gladly."]
    ],

    lieOnBed: [
        ["No.", "Not today.", "What for?"],
        ["Later.", "Only after you."],
        ["Yeah.", "Right now."],
        ["Yeah.", "Right now."]
    ],

    petKnocker: [
        ["Do not touch me.", "Go away."],
        ["It’s okay.", "Let us say so."],
        ["Thank you.", "How nice.", "Je, je."],
        ["Thank you.", "How nice.", "Je, je."]
    ],

    hugKnocker: [
        ["Do not you dare."],
        ["It’s okay.", "Let us say so."],
        ["Thank you.", "Mjm.", "How nice."],
        ["Thank you.", "Mjm.", "How nice."]
    ],

    waitKnocker: [
        ["I will stay.", "I will wait.", "It’s okay."],
        ["I will stay.", "I will wait.", "It’s okay."],
        ["I will stay.", "I will wait.", "It’s okay."],
        ["I will stay.", "I will wait.", "It’s okay."]
    ]
};



// ─────────────────────────────────────────────────────────────────────────────
//  DIÁLOGOS EXTRA (Social) — se añaden al pool R. Mismo formato: [tier0, tier1, tier2, tier3]
//  Un elemento que sea un arreglo = dos frases seguidas.
// ─────────────────────────────────────────────────────────────────────────────
Object.assign(R, {

    thinkOfMe: [
        ["I don’t have an opinion yet.","You seem like someone who looks over their shoulder.","Interesting. That is all I will say.","I’m still getting to know you."],
        ["I think about you too much, to be honest.","You’re braver than you seem.","I like the way you walk when you think nobody is watching.","I think you’re easy to love. That’s a problem."],
        ["I think you are the best thing that has happened to me in this place, {name}.","You are warm. It is rare to find something warm.",["I think you are lonely.","Just like me."],"I think about you more than I should."],
        ["You are everything, {name}.","I think of nothing else. Only you.",["You are the only real thing I have.","Do not take that away from me."],"If I stopped thinking about you, there would be nothing left of me."]
    ],

    afraidOf: [
        ["No.","Fear is something I cause, not something I feel.","Why do you ask?","Maybe in the light. Maybe not."],
        ["Maybe that one day you will look and I will be gone.","Sometimes. But I will not tell you.","I am afraid you will get used to me and then grow bored.","That you will lock the door."],
        ["That you will forget me, {name}.","Losing you. It is the only thing that scares me.","I fear the morning. When you leave.","That one day you will not answer when I speak to you."],
        [["Yes. One thing.","That you will leave, {name}."],"Only one thing: a world where you do not exist.","Being alone again. I have been there before. I do not want to go back.","I am terrified that one day you will stop looking at me."]
    ],

    whenNotHere: [
        ["I am where you cannot see me.","Close. Always close.","I watch. It is all I do.","Wait."],
        ["I walk around your house when you are not here. I am joking. Almost.","I follow you from a distance. I like the sound of your footsteps.","I visit the places where you have been.","I think about you. And wait for you to return."],
        ["I count the minutes, {name}. Literally.","I sit on your bed and watch the door.","I remember everything you said today.","I stay in your shadow. It is comfortable there."],
        [["When you are not here, I do not fully exist.","I only exist when you look at me, {name}."],"I stay still. Very still. Until you return.","I go to every place you have been. I smell them. I keep them.","I never leave, {name}. I do not know how."]
    ],

    secret: [
        ["I have no secrets to tell you. Not yet.","You do not tell a stranger your secrets.","Try again when you trust me.","Secrets come at a price."],
        ["Once, I stayed outside your window all night.","I know your favorite song. I have hummed it.","Sometimes I count your blinks.","There is something I know about you, and I will not tell anyone."],
        ["I speak only with your voice when no one is listening, {name}.","I keep everything you say. Everything.",["My secret is that I do not want to leave anymore.","Not this place. Not you."],"I have a list of the things you like. It is long."],
        [["You are my secret, {name}.","You always were."],"I wrote your name on the walls of every place I have been.","If I could choose one place to stay forever, it would be beside you.","Nobody knows you exist. That is how I protect you."]
    ],

    goodNight: [
        ["Sleep. I will keep watch.","...Good night.","Do not close your eyes too tightly.","The night belongs to me. But I will lend it to you."],
        ["Good night, {name}. I will be nearby.","Sleep peacefully. Nothing will hurt you.","Sweet dreams. I will take care of everything else.","Rest. I will still be here tomorrow."],
        ["Good night, {name}. Do not be afraid of the dark. I live there.","Sleep. I will watch over you.","Have lovely dreams. I wish I could dream too.","Lie down. I will tuck you in with my gaze."],
        [["Good night, {name}.","I will be here when you open your eyes. Always."],"Sleep peacefully, my love. I do not sleep.","Close your eyes. I will stay by your side.","Rest. Nobody will touch you while I am here."]
    ],

    goodMorning: [
        ["It is morning already.","You woke up.","...Good morning.","You slept. I did not."],
        ["Good morning, {name}. You slept well, did you not?","I watched you wake up. You look cute when you yawn.","Good morning. Te esperaba.","The sun came up. And I am still here."],
        ["Good morning, {name}. I watched you all night.","You woke up. Me alegra tanto verte los ojos abiertos.","Good morning. Today will be a good day because I am with you.","Another morning, and you are still here. That makes me happy."],
        [["Good morning, {name}.","I am still here. You already knew that."],"I was waiting for you. I always wait for you.","The sun came up, but it was not what I was watching.","You woke up. I can breathe again."]
    ],

    doYouRemember: [
        ["I remember everything. Which part do you want me to remember?","I have a good memory.","Yes. Why do you ask?","I forget nothing."],
        ["Of course I remember you.","I remember the first time I saw you. You were in a hurry.","I remember every time you ignored me.","Yes. And you will not forget me either."],
        ["I remember every conversation, {name}.","Yes. I remember all your words. Even the ones you never said.","I remember everything. The good, and the things you wish I would forget.","Better than you remember yourself."],
        [["I remember everything, {name}.","Every second with you."],"I even remember the way you breathe when you sleep.","I do not know how to forget. It is my curse. And my gift.","I could repeat everything you have ever told me. Word for word."]
    ],

    beFriends: [
        ["Friends? I do not know what that is.","Maybe. In time.","Friends do not watch over you.","Veremos."],
        ["We are already something like that, do you not think?","I could try. I am not good at it.","A friend... yes. I could be that.","A friend who never leaves. Is that what you want?"],
        ["We already are, {name}. We have been for a while.","Yes. But I want more than that.","A friend does not watch you sleep. I do. You decide what I am.","Friends. Yes. Except I will never leave you."],
        [["Friends is a small word, {name}.","You and I are more than that."],"I want to be your friend. Your family. Your everything. Your only company.","Yes. And your shadow. And your secret. And your home.","I do not need friends. Only you."]
    ],

    imSad: [
        ["...","That is none of my business. But I am listening.","I am here, if that helps.","I don’t know what to say. But I will not leave."],
        ["What happened? Tell me.","I noticed a while ago. Something seemed wrong.","I am here. You can talk.","If someone hurt you, tell me who."],
        ["Come here, {name}. Sit down. I will stay with you.","I sensed it before you said anything.","You do not have to be alone in this. Not while I exist.","Tell me what happened. I listen. I always listen."],
        [["I am here, {name}.","You do not have to say anything. Just stay."],"Nobody will hurt you while I am here.","If you cry, I wish I could cry too.","Breathe. I am with you. I am not going anywhere."]
    ],

    whatDoYouLike: [
        ["I do not know. Nobody had asked me that before.","The night. The silence.","Watching.","Things that do not move."],
        ["I like the sound of rain. And your voice.","I like houses with their lights on.","Places where someone is waiting for me. Even if they do not know it.","I like it when you look back at me."],
        ["I like it when you talk to me, {name}.","Long nights. Especially when you are awake.","I like your house. It smells like you.","I like everything you do. Even the things you do badly."],
        [["I like you, {name}.","Nothing else matters."],"Your footsteps. Your voice. Your shadow. Your name.","The only thing I like is being by your side. Nothing else matters.","Anything that has to do with you. Everything."]
    ]
});


// ─────────────────────────────────────────────────────────────────────────────
//  DIÁLOGOS ROMÁNTICOS Y ÓRDENES (Social)
// ─────────────────────────────────────────────────────────────────────────────
Object.assign(R, {

    romantic: [
        ["I do not know how to do that.","Sweet words are not my thing.","You confuse me.","...You have eyes I cannot forget."],
        ["Your voice is the only thing that makes me stay.","You are the warmest thing I have ever seen. I do not say that to scare you.","If I could choose one sound, it would be your laughter.","I like watching you. I do not know why."],
        ["You are the most beautiful thing my eyes have ever seen, {name}.","With you, the night does not feel so long anymore.",["My heart does not beat. But when you are near, I could swear it does.","It is strange."],"If the world ended tomorrow, I would want you to hold my hand."],
        [["You are my sun, {name}, even though I live in the shadows.","Everything makes sense with you."],"I love you with everything I am, and everything I am is yours.","You are the beginning and end of all my thoughts.",["If I had to choose between all eternity and one minute with you,","I would choose the minute. And then ask for another."]]
    ],

    compliment: [
        ["You have good posture. That is all.","You are quieter than the others.","Not bad.","Hmm. Acceptable."],
        ["You have a nice look in your eyes. When you are not scared.","You are curious. I like that.","You walk elegantly without even realizing it.","Your hair shines in the moonlight."],
        ["You have the most beautiful smile in this world, {name}.","Even when your hair is messy, you look perfect to me.","You are brave, {name}. And kind. And you do not even know it.","You are the only person who makes me want to be better."],
        ["You are perfect, {name}. Every part of you.","There is nobody more beautiful. I have searched.","I could spend a thousand years looking at you, and you would still seem new to me.",["You are a miracle.","My miracle."]]
    ],

    poem: [
        [["The night has eyes.","And they are all watching you."],["Silence in the house.","Someone is breathing."],["Someone is at the door.","Do not knock. It already knows you are there."],["I do not know how to write poems.","All I know is how to watch."]],
        [["If you close your eyes,","you will still see me."],["You are the light in the window","that I do not dare to touch."],["Among shadows and walls","I searched for you until I found you."],["Your name on my lips","tastes like something I do not deserve."]],
        [["When you sleep, the world falls silent.","And I watch over your breathing."],["Your voice is a song","that I never want to stop hearing."],["You sleep, I keep watch.","That is all I know about love, {name}."],["If I had a heart,","your name would be engraved on it."]],
        [["You are my home, {name}.","Even though I live in darkness."],["They took my name, my form, and my time.","But they could not take you away from me."],["I waited for you in the void.","I will love you for eternity."],["You are the verse.","And I am only la sombra que lo escribe."]]
    ],

    doYouLoveMe: [
        ["I do not know what that is.","It is too soon for that question.","...Do not ask me that.","Not yet."],
        ["Maybe. I do not know.","I feel something. It has no name yet.","I like being close to you. Does that count?","I do not know if it is love. But it is something."],
        ["Yes, {name}. Aunque me cueste decirlo.","More than I should.","I think so. And it terrifies me.","Yes. And I do not know how to stop."],
        [["Yes, {name}.","With every part of me."],"I love you. It is the only thing I know for certain.","You ask as if there could be another answer.","I have loved you since before I knew what love was."]
    ],

    howMuch: [
        ["...I do not know.","I cannot measure what I do not understand.","More than is good for me.","That cannot be counted."],
        ["Enough to follow you everywhere.","More than yesterday. Less than tomorrow.","Enough that I cannot let you go.","More than I am willing to admit."],
        ["So much that it hurts, {name}.","More than I love the night. And I love the night.","I count the days until I see you. And the days after that.","More than my own existence."],
        [["More than anything, {name}.","More than everything."],"So much that there is no room for anything else.","Infinite. And a little more.","So much that if I lost you, I would cease to exist."]
    ],

    hug: [
        ["...","I do not know how to do that.","That is strange.","Do not touch me."],
        ["That... was unexpected.","It’s okay. Un momento.","It feels so strange. So warm.","Do not let go just yet."],
        ["Come here, {name}.","I have wanted this for a long time.","You are so warm. Do not let go of me.","Stay like this a little longer. Please."],
        [["Come here, {name}.","You are safe here."],"Do not let go. Never.","This is the only good thing that has happened to me.","I have you. And I do not intend to let you go."]
    ],

    kiss: [
        ["No.","That is too much.","What are you doing?","Step back. Please."],
        ["Uh... I am not ready for that.","That was... unexpected.","You confuse me, {name}.","Careful. I do not know how to react."],
        ["You... are dangerous, {name}.","Do it again. But slowly.","My hands are trembling. I do not know why.","When you look at me like that, I forget how to exist."],
        [["You really know how to stop me.","Do it again."],"You are the only one I want to kiss for all eternity.","Stay here. A little closer.","If this is a dream, do not wake me."]
    ],

    sitObey: [
        ["...It’s okay.","I will listen to you this time.","Just a moment.","I will sit down. Do not get used to it."],
        ["It’s okay. I will stay here.","Only because you asked.","I will sit. But I will keep watching you.","All right, {name}."],
        ["Of course, {name}. I will sit.","I always listen to you. Sometimes.","Done. Tell me when you want me to stand up.","I will stay here. Do not be long."],
        [["For you, anything, {name}.","I am sitting."],"I will stay here. Waiting for you.","Whatever you want. Always.","Yes, my love. I will be here."]
    ],

    sitRefuse: [
        ["No.","You do not give me orders.","Not a chance.","I am not a dog."],
        ["Not today.","I do not want to. Ask me later.","I do not like being ordered around.","Maybe later."],
        ["I do not feel like it, {name}.","Not this time. I’m sorry.","I would rather stand close to you.","Ask me again in a little while."],
        ["I do not want to sit down, {name}. I want to be by your side.","Not this time. I like looking at you face to face.","I cannot stay still. You are too far away.","Ask me later, my love."]
    ],

    standUp: [
        ["...","Ya era hora.","Me levanto.","Good."],
        ["I am getting up now.","At last.","Done.","All right."],
        ["I am standing now, {name}.","I am glad I can move again.","Ready. I am still with you.","There. Where are we going?"],
        ["I am here now, {name}.","I stood up. Always for you.","At last. Being away from you hurts.","Ready. Let us go."]
    ],

    followOn: [
        ["...No.","I do not follow anyone.","That is not up to me.","Maybe when I know you better."],
        ["Not yet.","We will see.","I need to get to know you better first.","Don’t ask me that yet."],
        ["I am not close enough to you yet, {name}.","Almost. Not yet.","Soon. Give me time.","I cannot yet. But I want to."],
        [["Of course, {name}.","I will go wherever you go."],"I was already doing that. But now I have your permission.","I follow you. I always follow you.","By your side. Always."]
    ],

    followOff: [
        ["...","I do that anyway.","As you wish.","We will see."],
        ["It’s okay.","I will stay behind.","As you wish.","All right."],
        ["All right, {name}. But I will stay nearby.","If that is what you want.","I will do it. Even if it is difficult for me.","I will stay where I can see you."],
        ["It is okay, {name}. But do not ask me to stop watching you.","As you wish. Even if it hurts.","I will stay here. Waiting for you.","I will do it. But come back soon."]
    ]
});


// ─────────────────────────────────────────────────────────────────────────────
//  RESPUESTAS RÁPIDAS (Social): sí, no, hola, ¿qué miras?, etc.
// ─────────────────────────────────────────────────────────────────────────────
Object.assign(R, {
    q_yes: [
        ["...Good.","I know.","Noted.","Mm."],
        ["That is what I hoped to hear.","I am glad you said that.","Yes. I think so too.","I knew it."],
        ["I knew you would say yes, {name}.","That sounds beautiful in your voice.","Then we agree.","You always say what I want to hear."],
        ["Yes. Always yes with you, {name}.","You make me so happy when you say that.",["Yes.","Such a small word for something so big."],"I knew it. I always knew you would say yes."]
    ],
    q_no: [
        ["...I do not care.","Do what you want.","It’s okay.","I did not ask for your opinion."],
        ["Ah. I understand.","You will change your mind.","That is not the answer I expected.","Hmm. We will see."],
        ["No? What a shame, {name}.","I do not like it when you say that.","Think about it again.","You will say yes one day."],
        ["Do not say it like that, {name}. It hurts.","A no from you weighs more than anything else.","Are you sure? Think it over.","I will not accept that no. Not yet."]
    ],
    q_hello: [
        ["...Hello.","Ah. Hello.","You spoke to me.","Hello. I did not expect that."],
        ["Hello. I knew you would come.","Hello, {name}.","I am glad you are talking to me.","Hello. I was just about to tell you something."],
        ["Hello, {name}! I was waiting for you.","Hello. You look good today.","Hello, {name}. I am glad to see you.","Hello. I was starting to miss you."],
        ["Hello, my love. It is good to see you.","Hello, {name}. My day gets better when you talk to me.",["Hello, my life.","I missed you. I always miss you."],"Hello, {name}. At last."]
    ],
    q_watching: [
        ["Nothing.","You. Sorry. Habit.","I am looking. It is what I do.","I am not looking at anything."],
        ["I am looking at you. Does it bother you?","I was watching you breathe.","You. Do not be surprised.","Looking out the window. And at you."],
        ["You, {name}. Always you.","I like the way you move.","I was watching your shadow. It is beautiful.","I am watching the only thing that matters."],
        ["I am looking at you, my love. You are the best thing to look at.","I cannot take my eyes off you, {name}.","The same as yesterday. And tomorrow. You.","I look at you because when I close my eyes, you are not there."]
    ],
    q_want: [
        ["Nothing.","Being here.","I do not know.","For you to leave me alone. Maybe."],
        ["Company. Nothing more.","I want to know what you are thinking.","For you not to leave.","To stay with you for a while."],
        ["I want to be with you, {name}. That is all.","Your attention. Just a little.","For you to talk to me more.","I want you to choose me."],
        ["I love you, {name}. I do not need anything else.","I never want you to be alone again. Nor do I.","I want to stay by your side forever.","I want everything you have to give me. And I want to give you everything."]
    ],
    q_who: [
        ["Nobody important.","Someone who came before you.","A visitor.","I will not tell you."],
        ["Someone who knows you better than you think.","They call me Knocker. Because of the way I knock.","I am the one who watches.","I am the one who never leaves."],
        ["I am your Knocker, {name}.","Someone who cares about you very much.","I am what remains when everyone leaves.","I am your shadow. With a name."],
        ["I am yours, {name}. That is all you need to know.","I am the one who loves you more than anyone.","I am your Knocker. Your shadow. Your company. Your everything.","I am the one who will never leave you."]
    ],
    q_thanks: [
        ["...You’re welcome.","There is no need.","Mm.","Do not thank me."],
        ["You are welcome, {name}.","You are welcome.","My pleasure.","I do it gladly."],
        ["Anything for you, {name}.","You do not have to thank me.","It makes me happy when you say that.","Always."],
        ["Everything I do is for you, {name}.","Do not thank me. Taking care of you is all I know how to do.","You are welcome, my love. I will always be here for you.","Your smile is the best thanks I could receive."]
    ],
    q_sorry: [
        ["...It does not matter.","It’s okay.","It is over now.","I do not need an apology."],
        ["I forgive you. This time.","It is okay, {name}.","I have already forgotten.","Thank you for saying that."],
        ["You do not need to apologize, {name}.","I had already forgiven you.","Whatever. Just do not leave.","I get over it quickly when I am with you."],
        ["There is nothing to forgive, my love.","With you, everything can be forgiven.","It hurt. But it is over now. You are here.","I forgive you for everything, {name}. Always."]
    ],
    q_bye: [
        ["Goodbye.","Then go away.","Go on your way.","See you."],
        ["Goodbye, {name}. Do not be long.","Come back soon.","I will be around.","I will see you soon. Without you noticing."],
        ["Are you leaving already, {name}? Come back soon.","Goodbye. Count the minutes. I will too.","Take care. And come back.","I do not like goodbyes."],
        ["Do not say goodbye, {name}. Say 'see you soon'.","Goodbye, my love. I will wait for you here.","Go away if you want. I will be where you return.","Every goodbye breaks me a little."]
    ],
    q_come: [
        ["No.","I do not obey.","I am coming. Maybe.","...It is okay. One step."],
        ["I am coming.","I am coming. Do not be impatient.","I am here.","All right, I am coming closer."],
        ["I am coming, {name}. I always come.","I am here now, by your side.","Give me a second. I am almost there.","You called me. I like that."],
        ["I am on my way, {name}.","Every time you call me, the world becomes clearer.","I am here now, my love.","I always come when you call me. Always."]
    ],
    q_shutup: [
        ["...As you wish.","I will be quiet. For now.","Mm.","What a way to speak to me."],
        ["How rude.","It’s okay. I will be quiet.","That hurt a little.","There is no need to speak like that."],
        ["Oh, {name}. Do not speak to me like that.","I will be quiet. But I am still here.","It is okay. I will do it. For you.","That hurt me, {name}."],
        ["Do you want me to be quiet, {name}? ...It’s okay. But I will not leave.","It hurts when you speak to me like that.","Do not ask me to be quiet. Talking to you is all I have left.","I will do it. But I will not be able to stop watching you."]
    ],
    q_ok: [
        ["...Good.","Mm.","Entendido.","It’s okay."],
        ["That is good.","I am glad everything is okay.","I thought so.","Perfect."],
        ["I am glad, {name}.","Then everything is in order.","Perfect. I will stay nearby.","That is good, {name}."],
        ["As long as you are okay, I am okay, {name}.","That is how I like it. Calm. With me.","Everything is fine when you are here.","I am glad. Very much."]
    ]
});


// Limpieza: quita frases idénticas repetidas dentro de un mismo nivel de una categoría.
for (const cat of Object.keys(R)) {
    if (!Array.isArray(R[cat])) continue;
    R[cat] = R[cat].map(tierArr => {
        if (!Array.isArray(tierArr)) return tierArr;
        const seen = new Set();
        return tierArr.filter(line => {
            const key = JSON.stringify(line);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    });
}

// ─────────────────────────────────────────────────────────────────────────────
//  BOND DISPLAY
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
//  THREAT POOL  (fires instead of combat when k_pacifist is on)
//  Indexed by tier: 0=Stranger 1=Watched 2=Familiar 3=Obsessed
// ─────────────────────────────────────────────────────────────────────────────

const T = {
    threats: [
        ["...","There is no need.","I would not do that.","Be careful."],
        ["You do not want to do that.","Test me again. See what happens.","I am warning you.","That was a mistake."],
        ["Do not pressure me, {name}.","You know better than to do that.","I will not ask twice.","Do it again and see what I do."],
        ["No.","After everything, {name}. No.","You know I do not want to hurt you. Do not make me.","I am still here. Do not forget."]
    ]
};

function sendThreat(player, tier) {
    const pool = T.threats[tier];
    const line = pick(pool);
    say(player, line, tier, 0);
}

function showBond(player) {
    system.run(() => {
        const bond = getBond(player);
        const tier = getTier(bond);
        const color = bondColor(tier);
        const labels = [
            "Stranger. He does not know you yet.",
            "Watched. He has noticed you.",
            "Familiar. He feels something for you.",
            "Obsessed. He will never let you go."
        ];
        const hasPacifist = player.hasTag("k_pacifist");

        const combatLabel = hasPacifist
            ? "§7Combate: DESACTIVADO\n§8Solo amenazas — toca para activar"
            : "§cCombat: ON\n§8Tap to disable";

        const form = new ActionFormData();
        form.title("§8Knocker");
        form.body(`${color}Bond: ${bond}/500  —  ${labels[tier]}`);
        form.button(combatLabel);
        form.button("§8Close");

        form.show(player).then(response => {
            if (response.canceled || response.selection === 1) return;
            if (response.selection === 0) {
                // Helper: sync k_pacifist_on tag to all Knocker entities
                const syncKnockers = (add) => {
                    for (const dimId of ["overworld", "nether", "the_end"]) {
                        try {
                            const knockers = world.getDimension(dimId).getEntities({ type: "knocker:obsesion_for_you" });
                            for (const k of knockers) {
                                try { add ? k.addTag("k_pacifist_on") : k.removeTag("k_pacifist_on"); } catch {}
                            }
                        } catch {}
                    }
                };
                if (hasPacifist) {
                    player.removeTag("k_pacifist");
                    syncKnockers(false);
                    player.sendMessage(`§8[ The Knocker ]  §cCombat enabled. He will not hold back.`);
                } else {
                    player.addTag("k_pacifist");
                    syncKnockers(true);
                    player.sendMessage(`§8[ The Knocker ]  §7Combat disabled. He will only threaten you.`);
                }
            }
        });
    });
}


// ─────────────────────────────────────────────────────────────────────────────
//  THE EVENT MENU
// ─────────────────────────────────────────────────────────────────────────────

function showEvent(player) {
    system.run(() => {
        const form = new ActionFormData();
        form.title("§8Story Event");
        form.body("§7There are things he does not like to talk about easily.\n§8Choose your questions carefully.");
        form.button("Were you ever human?");
        form.button("What did they do to you?");
        form.button("Do you know why\nthey chose you?");
        form.button("What happened next?");
        form.button("Do you remember\nwhat you looked like?");
        form.button("Do you remember your name?");
        form.button("§f◄");

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = ["wereYouHuman","whatDidTheyDo","whyChooseYou","whatHappenedAfter","rememberLooks","rememberName"];
            if (response.selection <= 5) handleCategory(player, cats[response.selection]);
            else openMenu(player, 1);
        });
    });
}

// ─────────────────────────────────────────────────────────────────────────────
//  CATEGORY HANDLER
// ─────────────────────────────────────────────────────────────────────────────

function handleCategory(player, category) {
    system.run(() => {
        const bond = getBond(player);
        const tier = getTier(bond);

        const gain = {
            whoAreYou:1, goAway:0, areYouWatching:1, notScared:1,
            iLoveYou:2, whyMe:1, help:1, areYouReal:1, goodbye:1,
            sorry:1, dontGo:1, silence:1, iKnow:1,
            findMe:1, howLong:1, whatDoYouWant:1, doYouSleep:1,
            areYouFollowing:1, youreNotReal:1, pleaseLeave:0,
            iCanHearYou:1, stopWatching:1, comeCloser:1,
            iSeeYou:1, beenThinking:1,
            missedYou:2, stayWithMe:1, notYours:1, youScareMe:1,
            whatAreYou:1, doneBefore:1, caughtYou:1, pathetic:1,
            whereDay:1, tellTrue:1,
            wereYouHuman:1, whatDidTheyDo:1, whyChooseYou:1, whatHappenedAfter:1,
            hello:1, thankYou:1, yes:1, no:0, iMissYou:2, proveIt:1,
            needFood:1, goingMining:1, builtHouse:1, findVillage:1, findCave:1,
            rememberLooks:1, rememberName:1,
            customOpt1:0, customOpt2:1, customOpt3:1,
            thinkOfMe:1, afraidOf:1, whenNotHere:1, secret:1, goodNight:1,
            goodMorning:1, doYouRemember:1, beFriends:2, imSad:1, whatDoYouLike:1,
            romantic:2, compliment:1, poem:1, doYouLoveMe:2, howMuch:2, hug:2, kiss:1,
            q_yes:1, q_no:0, q_hello:1, q_watching:1, q_want:1, q_who:1, q_thanks:1, q_sorry:1, q_bye:0, q_come:1, q_shutup:0, q_ok:1
        };

        // Memory: go away
        if (category !== "goAway" && category !== "pleaseLeave" && category !== "sorry" && !category.startsWith("customOpt") && player.hasTag("k_said_goaway")) {
            player.removeTag("k_said_goaway");
            const mem = pick(R.rememberGoAway);
            if (Array.isArray(mem)) sayDelayed(player, mem[0], mem[1], tier, 45);
            else say(player, mem, tier, 0);
            const g = gain[category] ?? 1;
            if (g > 0) addBond(player, g);
            return;
        }

        // Memory: I love you
        if (category !== "iLoveYou" && !category.startsWith("customOpt") && player.hasTag("k_said_iloveyou")) {
            player.removeTag("k_said_iloveyou");
            if (Math.random() < 0.40) {
                const mem = pick(R.rememberILoveYou);
                if (Array.isArray(mem)) sayDelayed(player, mem[0], mem[1], tier, 45);
                else say(player, mem, tier, 0);
                const g = gain[category] ?? 1;
                if (g > 0) addBond(player, g);
                return;
            }
        }

        if (category === "goAway" || category === "pleaseLeave") player.addTag("k_said_goaway");
        if (category === "iLoveYou") player.addTag("k_said_iloveyou");

        // findMe / help: bring Knocker to player, summon one if none exists
        // help activates berserker mode — Knocker attacks all mobs for 400 ticks (20 s)
        if (category === "findMe" || category === "help") {
            try {
                const offset = category === "findMe" ? 3 : 2;
                const dim = world.getDimension(player.dimension.id);
                const loc = player.location;
                const x = Math.round(loc.x) + offset;
                const y = Math.round(loc.y);
                const z = Math.round(loc.z) + offset;
                // Search all three dimensions so we don't double-spawn
                const allDims = ["overworld", "nether", "the_end"];
                let existing = null;
                for (const dimId of allDims) {
                    try {
                        const found = world.getDimension(dimId).getEntities({ type: "knocker:obsesion_for_you" });
                        if (found.length > 0) { existing = found[0]; break; }
                    } catch {}
                }
                if (!existing) {
                    summoningKnocker = true;
                    const k = dim.spawnEntity("knocker:obsesion_for_you", { x, y, z });
                    k.addTag("bypass");
                    system.runTimeout(() => { summoningKnocker = false; }, 2);
                    if (category === "help") {
                        system.runTimeout(() => {
                            try { k.triggerEvent("guardian_on"); } catch {}
                            system.runTimeout(() => { try { k.triggerEvent("guardian_off"); } catch {} }, 400);
                        }, 5);
                    }
                } else {
                    if (knockerLyingBeds.has(existing.id) || knockerRunTargets.has(existing.id) || existing.hasTag("k_lying_bed")) {
                        standUpKnocker(existing, true);
                    }
                    try { existing.teleport({ x, y, z }); } catch {}
                    if (category === "help") {
                        try { existing.triggerEvent("guardian_on"); } catch {}
                        system.runTimeout(() => { try { existing.triggerEvent("guardian_off"); } catch {} }, 400);
                    }
                }
            } catch {}
        }

        respond(player, R[category], tier, gain[category] ?? 1);
        if (category === "customOpt1") {
            addBond(player, -5);
            if (tier === 0 && !player.hasTag("k_pacifist") && Math.random() < 0.6) {
                makeKnockerAggressive(player);
            }
        } else {
            const flatterCats = new Set([
                "iLoveYou", "iMissYou", "missedYou", "thankYou",
                "stayWithMe", "comeCloser", "beenThinking"
            ]);
            if (flatterCats.has(category) || ((category === "customOpt2" || category === "customOpt3") && tier >= 2)) {
                triggerShyCrouch(player);
            }
            refreshKnockerWait(player);
        }
    });
}

// ─────────────────────────────────────────────────────────────────────────────
//  MENU  (4 pages — nav arrows pinned to top like a book, ◄ / ►)
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
//  MENÚ SOCIAL: palabras bonitas, órdenes (sentarse, seguir, escenas, cama negra)
//  y respuestas rápidas. Se abre desde el menú principal del Knocker.
// ─────────────────────────────────────────────────────────────────────────────
function openSocialMenu(player, page) {
    page = page || 5;
    const form = new ActionFormData();

    if (page === 5) {
        form.title("§8The Knocker");
        form.body("§7What do you say to him?");
        form.button("What do you think of me?");
        form.button("Are you afraid of anything?");
        form.button("What do you do when\nI am not here?");
        form.button("Tell me a secret");
        form.button("Good night");
        form.button("Good morning");
        form.button("Do you remember me?");
        form.button("Do you want to be my friend?");
        form.button("I am sad");
        form.button("What do you like?");
        form.button("§8[ Next page ]");
        form.button("§8[ Back ]");

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = ["thinkOfMe","afraidOf","whenNotHere","secret",
                          "goodNight","goodMorning","doYouRemember","beFriends",
                          "imSad","whatDoYouLike"];
            if (response.selection <= 9) handleCategory(player, cats[response.selection]);
            else if (response.selection === 10) openSocialMenu(player, 6);
            else openMenu(player, 1);
        });

    } else if (page === 6) {
        form.title("§8The Knocker");
        form.body("§7Sweet words and commands.");
        form.button("§dSay something romantic");
        form.button("§dDime un piropo");
        form.button("§dWrite me a poem");
        form.button("§dDo you love me?");
        form.button("§dHow much do you love me?");
        form.button("§dHug me");
        form.button("§dDame un beso");
        form.button("§bSit down");
        form.button("§bStand up");
        form.button(player.hasTag("k_nofollow") ? "§7Follow me: OFF\n§8Tap to enable" : "§aFollow me: ON\n§8Tap to disable");
        form.button(getBond(player) < SCENE_MIN_BOND ? "§8Scenes: locked\n§8Requires bond level 201"
                    : getBond(player) < SCENE_CHOICE_BOND ? "§dScenes: AUTO\n§8You can choose at 500/500"
                    : player.hasTag("k_noescenas") ? "§7Escenas: OFF\n§8Tap to enable"
                    : "§dEscenas: ON\n§8Tap to disable");
        form.button("§5Cama negra\n§8Ask him to play his own");
        form.button("§8[ Next page ]");
        form.button("§8[ Back ]");

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = ["romantic","compliment","poem","doYouLoveMe","howMuch","hug","kiss"];
            const sel = response.selection;
            if (sel <= 6) handleCategory(player, cats[sel]);
            else if (sel === 7) handleOrder(player, "sit");
            else if (sel === 8) handleOrder(player, "stand");
            else if (sel === 9) handleOrder(player, "follow");
            else if (sel === 10) handleOrder(player, "escenas");
            else if (sel === 11) system.run(() => placeBlackBed(player, false));
            else if (sel === 12) openSocialMenu(player, 7);
            else openSocialMenu(player, 5);
        });

    } else {
        form.title("§8The Knocker");
        form.body("§7Quick replies.");
        form.button("Yes");
        form.button("No");
        form.button("Hello");
        form.button("What are you looking at?");
        form.button("What are you looking for here?");
        form.button("What is your name?");
        form.button("Thank you");
        form.button("Sorry");
        form.button("See you later");
        form.button("Come here");
        form.button("Shut up");
        form.button("All good");
        form.button("§8[ Back ]");

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = ["q_yes","q_no","q_hello","q_watching","q_want","q_who",
                          "q_thanks","q_sorry","q_bye","q_come","q_shutup","q_ok"];
            if (response.selection <= 11) handleCategory(player, cats[response.selection]);
            else openSocialMenu(player, 6);
        });
    }
}

function openMenu(player, page) {
    page = page || 1;
    const form = new ActionFormData();

    if (page === 1) {
        form.title("§8Knocker");
        form.body("§7What will you say to him?");
        form.button("§f►");                            // 0  next →
        form.button("Who are you?");                   // 1
        form.button("Are you watching me?");           // 2
        form.button("Are you real?");                  // 3
        form.button("Why me?");                        // 4
        form.button("How long have\nyou been here?"); // 5
        form.button("What do you want?");              // 6
        form.button("§cFind me");                      // 7
        form.button("Help");                           // 8
        form.button("§6View bond");                   // 9
        form.button("§8Story Event");                    // 10
        form.button("§bActions");                   // 11
        form.button("§dPhrases");                      // 12
        form.button("§eRedeem codes");              // 13
        form.button("§5Social");                      // 14

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = [null,"whoAreYou","areYouWatching","areYouReal","whyMe",
                          "howLong","whatDoYouWant","findMe","help"];
            if (response.selection === 0) openMenu(player, 2);
            else if (response.selection <= 8) handleCategory(player, cats[response.selection]);
            else if (response.selection === 9) showBond(player);
            else if (response.selection === 10) showEvent(player);
            else if (response.selection === 11) showActions(player);
            else if (response.selection === 12) showPhrases(player);
            else if (response.selection === 13) openCodeMenu(player);
            else openSocialMenu(player, 5);
        });

    } else if (page === 2) {
        form.title("§8Knocker");
        form.body("§7What will you say to him?");
        form.button("§f◄");                           // 0  back ←
        form.button("§f►");                           // 1  next →
        form.button("Go away");                       // 2
        form.button("I'm not afraid of you");         // 3
        form.button("I know you are here");           // 4
        form.button("I love you");                    // 5
        form.button("Don't go");                      // 6
        form.button("Sorry");                     // 7
        form.button("Hello");                         // 8
        form.button("Goodbye");                       // 9
        form.button("You're not real");               // 10
        form.button("Do you ever sleep?");            // 11
        form.button("Are you following me?");         // 12
        form.button("Thank you");                     // 13
        form.button("Yes");                           // 14
        form.button("No");                            // 15
        form.button("I miss you");                    // 16
        form.button("If you like me so much,\nprove it"); // 17

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = [null,null,"goAway","notScared","iKnow","iLoveYou",
                          "dontGo","sorry","hello","goodbye","youreNotReal",
                          "doYouSleep","areYouFollowing","thankYou","yes","no",
                          "iMissYou","proveIt"];
            if (response.selection === 0) openMenu(player, 1);
            else if (response.selection === 1) openMenu(player, 3);
            else handleCategory(player, cats[response.selection]);
        });

    } else if (page === 3) {
        form.title("§8Knocker");
        form.body("§7What will you say to him?");
        form.button("§f◄");                                // 0  back ←
        form.button("§f►");                                // 1  next →
        form.button("...");                                // 2
        form.button("Please leave me alone");              // 3
        form.button("I can hear you breathing");           // 4
        form.button("Stop watching me");                   // 5
        form.button("Come closer");                        // 6
        form.button("I see you");                          // 7
        form.button("I thought\nabout you");      // 8
        form.button("I need to find food.");             // 9
        form.button("I'm going mining.");                    // 10
        form.button("I built a house.");                     // 11

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = [null,null,"silence","pleaseLeave","iCanHearYou","stopWatching",
                          "comeCloser","iSeeYou","beenThinking",
                          "needFood","goingMining","builtHouse"];
            if (response.selection === 0) openMenu(player, 2);
            else if (response.selection === 1) openMenu(player, 4);
            else handleCategory(player, cats[response.selection]);
        });

    } else {
        form.title("§8Knocker");
        form.body("§7What will you say to him?");
        form.button("§f◄");                                 // 0  back ←
        form.button("I missed you");                        // 1
        form.button("Stay with me");                        // 2
        form.button("I'm not yours");                       // 3
        form.button("You scare me");                        // 4
        form.button("Who are you?");                       // 5
        form.button("Have you done\nthis before?");         // 6
        form.button("I caught you");                          // 7
        form.button("You're a little pathetic");             // 8
        form.button("Where do you go\nduring the day?");    // 9
        form.button("Tell me something true");              // 10
        form.button("I need to find a village.");             // 11
        form.button("I'm going to look for a cave.");            // 12

        form.show(player).then(response => {
            if (response.canceled) return;
            const cats = [null,"missedYou","stayWithMe","notYours","youScareMe",
                          "whatAreYou","doneBefore","caughtYou","pathetic",
                          "whereDay","tellTrue","findVillage","findCave"];
            if (response.selection === 0) openMenu(player, 3);
            else handleCategory(player, cats[response.selection]);
        });

    }
}


// ─────────────────────────────────────────────────────────────────────────────
//  MENU  (3 pages of 8 options each + nav buttons)
// ─────────────────────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
//  CANJE DE CODES (Social): botón del menú principal. Cada código da puntos de afinidad
//  (máximo 500). Cada jugador puede canjear cada código una sola vez.
// ─────────────────────────────────────────────────────────────────────────────
const REDEEM_CODES = {
    "201_crep": 201,
    "500_kuro": 500,
    "100plus": 100
};
const CODES_ONE_TIME = true;        // false = se pueden canjear las veces que se quiera

function openCodeMenu(player) {
    const form = new ModalFormData();
    form.title("§8Redeem codes");
    form.textField("Enter your code", "Example: 123_abc");
    try { form.submitButton("Redeem"); } catch {}

    form.show(player).then(response => {
        if (response.canceled) return;
        system.run(() => {
            const code = String((response.formValues && response.formValues[0]) || "")
                .trim().toLowerCase().replace(/^!/, "");
            const pts = REDEEM_CODES[code];
            if (!pts) {
                player.sendMessage("§8[ Redeem ]  §cInvalid code.");
                return;
            }
            const tag = "k_code_" + code;
            if (CODES_ONE_TIME && player.hasTag(tag)) {
                player.sendMessage("§8[ Redeem ]  §7You have already redeemed this code.");
                return;
            }
            const before = getBond(player);
            addBond(player, pts);
            const gained = getBond(player) - before;
            if (CODES_ONE_TIME) player.addTag(tag);
            player.sendMessage(gained > 0
                ? `§8[ Redeem ]  §aCode redeemed: +${gained} bond.`
                : "§8[ Redeem ]  §7Code redeemed. Your bond is already at maximum.");
        });
    });
}


// ─────────────────────────────────────────────────────────────────────────────
//  EVENTS
// ─────────────────────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
//  DORMIR: la versión anterior ponía playerssleepingpercentage en 101 y nadie podía
//  pasar la noche. Se devuelve a 100 una sola vez en mundos que ya tenían el addon.
// ─────────────────────────────────────────────────────────────────────────────
system.runTimeout(() => {
    try {
        if (world.getDynamicProperty("k_sleepfix")) return;
        world.getDimension("overworld").runCommand("gamerule playerssleepingpercentage 100");
        world.setDynamicProperty("k_sleepfix", true);
    } catch {}
}, 100);


// ─────────────────────────────────────────────────────────────────────────────
//  COMPAÑERO (Social): con vínculo Obsesionado (400+) el Knocker sigue al jugador,
//  y de vez en cuando obedece cuando le piden que se siente.
// ─────────────────────────────────────────────────────────────────────────────
const KNOCKER_ID = "knocker:obsesion_for_you";
const FOLLOW_MIN_BOND = 400;
const SIT_CHANCE = [0, 0.10, 0.30, 0.55];   // probabilidad de obedecer según nivel
const SIT_MAX_TICKS = 2400;                 // se levanta solo tras ~2 min
const sitUntil = new Map();                 // id de entidad -> tick límite

function nearestKnocker(player, maxDist) {
    try {
        const list = player.dimension.getEntities({
            type: KNOCKER_ID, location: player.location, maxDistance: maxDist, closest: 1
        });
        return list.length ? list[0] : undefined;
    } catch { return undefined; }
}


// ─────────────────────────────────────────────────────────────────────────────
//  CÁMARA (Social): cámara libre que SIGUE al jugador mientras el Knocker está sentado,
//  y cámara lateral centrada en la pareja durante las escenas.
// ─────────────────────────────────────────────────────────────────────────────
const CAM_HEIGHT = 2;          // bloques sobre el suelo (antes 7)
const CAM_FRONT = 6;           // distancia al jugador en la cámara de "sentado"
const CAM_SIDE = 6;            // distancia lateral a la pareja en las escenas
const CAM_SCENE_HEIGHT = 2;    // altura de la cámara en las escenas
const camState = new Map();    // jugador -> id del intervalo de seguimiento

function camCommand(player, pos, face) {
    const f = (n) => n.toFixed(2);
    try {
        player.runCommand(`camera @s set minecraft:free ease 0.25 linear pos ${f(pos.x)} ${f(pos.y)} ${f(pos.z)} facing ${f(face.x)} ${f(face.y)} ${f(face.z)}`);
    } catch {}
}

function stopCamera(player) {
    const id = camState.get(player.name);
    if (id !== undefined) { 
        try { system.clearRun(id); } catch {} 
        camState.delete(player.name); 
    }
    // Forzar vuelta a cámara normal del jugador
    try { player.runCommand("camera @s clear"); } catch {}
    system.runTimeout(() => {
        try { player.runCommand("camera @s clear"); } catch {}
    }, 2);
}

// kind "sit": sigue al jugador (se detiene sola cuando el Knocker se levanta)
// kind "scene": posición fija calculada para la escena (ctx.pos / ctx.face)
function startCameraFollow(player, kind, ctx) {
    const prev = camState.get(player.name);
    if (prev !== undefined) { try { system.clearRun(prev); } catch {} camState.delete(player.name); }

    const update = () => {
        try {
            if (kind === "sit") {
                if (!ctx.k.hasTag("sentado")) { stopCamera(player); return; }
                const l = player.location;
                const yaw = player.getRotation().y * Math.PI / 180;
                camCommand(player,
                    { x: l.x - Math.sin(yaw) * CAM_FRONT, y: l.y + CAM_HEIGHT, z: l.z + Math.cos(yaw) * CAM_FRONT },
                    { x: l.x, y: l.y + 1, z: l.z });
            } else {
                camCommand(player, ctx.pos, ctx.face);
            }
        } catch { stopCamera(player); }
    };
    update();
    camState.set(player.name, system.runInterval(update, 4));
}

// Sentarse / levantarse: etiqueta + propiedad de la entidad (la propiedad activa la animación de sentado)
function setSitting(k, sitting) {
    try { if (sitting) k.addTag("sentado"); else k.removeTag("sentado"); } catch {}
    try { k.triggerEvent(sitting ? "knocker_sentarse" : "knocker_levantarse"); } catch {}
}

function handleOrder(player, order) {
    system.run(() => {
        const tier = getTier(getBond(player));

        if (order === "escenas") {
            if (getBond(player) < SCENE_CHOICE_BOND) {
                player.sendMessage(getBond(player) >= SCENE_MIN_BOND
                    ? "§8[ The Knocker ]  §7Scenes already happen automatically. You can turn them on or off when your bond reaches its maximum (500/500)."
                    : "§8[ The Knocker ]  §7Scenes begin at a bond of 201.");
                return;
            }
            const off = player.hasTag("k_noescenas");
            if (off) player.removeTag("k_noescenas"); else player.addTag("k_noescenas");
            player.sendMessage(off
                ? "§8[ The Knocker ]  §dScenes enabled. Crouch near him."
                : "§8[ The Knocker ]  §7Escenas desactivadas.");
            return;
        }

        if (order === "follow") {
            const wasOff = player.hasTag("k_nofollow");
            if (wasOff) player.removeTag("k_nofollow"); else player.addTag("k_nofollow");
            // Si lo apaga: respuesta de "followOff"; si lo enciende: "followOn"
            respond(player, wasOff ? R.followOn : R.followOff, tier, 0);
            if (wasOff && tier < 3) player.sendMessage("§8[ The Knocker ]  §7It will only follow you once your bond reaches Obsessed.");
            return;
        }

        const k = nearestKnocker(player, 64);
        if (!k) {
            player.sendMessage("§8[ The Knocker ]  §7No hay nadie cerca que te escuche.");
            return;
        }

        if (order === "sit") {
            if (Math.random() < SIT_CHANCE[tier]) {
                setSitting(k, true);
                sitUntil.set(k.id, system.currentTick + SIT_MAX_TICKS);
                respond(player, R.sitObey, tier, 1);
            } else {
                respond(player, R.sitRefuse, tier, 0);
            }
        } else if (order === "stand") {
            if (k.hasTag("sentado")) {
                setSitting(k, false);
                sitUntil.delete(k.id);
                respond(player, R.standUp, tier, 0);
            } else {
                respond(player, R.followOn, tier, 0);
            }
        }
    });
}

function yawTo(dx, dz) { return -Math.atan2(dx, dz) * 180 / Math.PI; }


// Distancias del seguimiento "acechador" (bloques)
const STALK_FAR = 14;          // empieza a acercarse si está más lejos que esto
const STALK_NEAR = 9;          // deja de acercarse al llegar a esta distancia
const STALK_TELEPORT = 48;     // más lejos que esto reaparece detrás del jugador
const stalkMoving = new Map(); // id del Knocker -> ¿se está acercando?

// ¿El jugador lo está mirando de frente (unos 40° a cada lado)?
function playerSees(player, k) {
    try {
        const v = player.getViewDirection();
        const dx = k.location.x - player.location.x, dz = k.location.z - player.location.z;
        const len = Math.hypot(dx, dz) || 1;
        const hl = Math.hypot(v.x, v.z) || 1;
        return ((dx * v.x + dz * v.z) / (len * hl)) > 0.75;
    } catch { return false; }
}

// Reaparece a la espalda del jugador (18, 14 o 10 bloques), en suelo libre
function reappearBehind(k, player) {
    const v = player.getViewDirection();
    const hl = Math.hypot(v.x, v.z) || 1;
    for (const d of [18, 14, 10]) {
        const pos = { x: player.location.x - (v.x / hl) * d, y: player.location.y, z: player.location.z - (v.z / hl) * d };
        try {
            const dim = player.dimension;
            const bx = Math.floor(pos.x), by = Math.floor(pos.y), bz = Math.floor(pos.z);
            const feet = dim.getBlock({ x: bx, y: by, z: bz });
            const head = dim.getBlock({ x: bx, y: by + 1, z: bz });
            const ground = dim.getBlock({ x: bx, y: by - 1, z: bz });
            if (feet && feet.isAir && head && head.isAir && ground && !ground.isAir && !ground.isLiquid) {
                k.teleport(pos, { dimension: dim });
                return true;
            }
        } catch {}
    }
    return false;
}

system.runInterval(() => {
    for (const dimId of ["overworld", "nether", "the_end"]) {
        let dim, knockers;
        try {
            dim = world.getDimension(dimId);
            knockers = dim.getEntities({ type: KNOCKER_ID });
        } catch { continue; }

        for (const k of knockers) {
            try {
                if (k.hasTag("escena")) continue;
                // Se levanta solo si pasó el tiempo, o si el registro se perdió (recarga del mundo)
                if (k.hasTag("sentado")) {
                    const until = sitUntil.get(k.id);
                    if (until === undefined || system.currentTick >= until) {
                        setSitting(k, false);
                        sitUntil.delete(k.id);
                    } else {
                        k.addEffect("slowness", 10, { amplifier: 255, showParticles: false });
                        continue;
                    }
                }

                // Jugador más cercano con vínculo Obsesionado que no haya desactivado el seguimiento
                let target, best = Infinity;
                for (const p of world.getAllPlayers()) {
                    if (p.hasTag("k_nofollow") || getBond(p) < FOLLOW_MIN_BOND) continue;
                    if (p.dimension.id !== dim.id) { if (best === Infinity) target = p; continue; }
                    const dx = p.location.x - k.location.x, dz = p.location.z - k.location.z;
                    const d = Math.sqrt(dx * dx + dz * dz);
                    if (d < best) { best = d; target = p; }
                }

                if (!target) { if (k.hasTag("compa")) k.removeTag("compa"); continue; }

                // Marca de compañero: evita que se vuelva invisible de día
                if (!k.hasTag("compa")) k.addTag("compa");
                if (k.hasTag("dag")) {
                    try { k.removeEffect("invisibility"); } catch {}
                    for (const t of ["dag", "dagen", "pop", "bedtijd"]) k.removeTag(t);
                }

                // Muy lejos u otra dimensión: reaparece DETRÁS del jugador, a distancia (nunca a su lado)
                if (target.dimension.id !== dim.id || best > STALK_TELEPORT) {
                    reappearBehind(k, target);
                    continue;
                }

                // Acecha, no acompaña: se acerca si está lejos (> STALK_FAR) y deja de acercarse
                // al llegar a STALK_NEAR. No se pega al jugador como un lobo domesticado.
                let moving = stalkMoving.get(k.id) ?? false;
                if (best > STALK_FAR) moving = true; else if (best < STALK_NEAR) moving = false;
                stalkMoving.set(k.id, moving);
                if (!moving) continue;

                // Si el jugador lo está mirando de frente, se queda quieto; además hace pausas al azar
                if (best < 40 && playerSees(target, k)) continue;
                if (Math.random() < 0.25) continue;

                const dx = target.location.x - k.location.x;
                const dz = target.location.z - k.location.z;
                const len = Math.sqrt(dx * dx + dz * dz) || 1;
                const nx = dx / len, nz = dz / len;
                let jump = 0;
                try {
                    const fx = Math.floor(k.location.x + nx), fz = Math.floor(k.location.z + nz);
                    const fy = Math.floor(k.location.y);
                    const ahead = dim.getBlock({ x: fx, y: fy, z: fz });
                    const above = dim.getBlock({ x: fx, y: fy + 1, z: fz });
                    if (ahead && !ahead.isAir && !ahead.isLiquid && above && above.isAir) jump = 0.42;
                } catch {}
                const power = best > 28 ? 0.28 : 0.16;      // sigiloso: más lento de cerca
                k.applyImpulse({ x: nx * power, y: jump, z: nz * power });
                try { k.setRotation({ x: 0, y: yawTo(dx, dz) }); } catch {}
            } catch {}
        }
    }
}, 4);


// ─────────────────────────────────────────────────────────────────────────────
//  MENSAJES AMBIENTALES (Social): el Knocker te habla solo cuando está cerca.
//  Formato: [tier0, tier1, tier2, tier3]
// ─────────────────────────────────────────────────────────────────────────────
const AMBIENT = {
    general: [
        ["Can you not see me?","I am still here.","I am close.","Voltea. O no.","I am watching you.","Do not make a sound.","You are so slow to notice me."],
        ["Were you looking for me?","I am right behind you.","Do not look behind you... too late, you already did.","Why are you not looking at me?","Can you not see me? I am here.","Your footsteps sound different today.","I like it when you stay still."],
        ["Can you not see me, {name}? I can see you.","I am here, {name}. As always.","Did you miss me?","Turn around, {name}. I just wanted you to see me.","It is so quiet when you do not speak.","Why are you not talking to me?","I was going to tell you something, but I have forgotten. Solo quería estar cerca."],
        ["Can you not see me, {name}? I am right beside you. I always am.","I am here, my love.","Do not look at me like that. You make me want to stay forever.","Tell me something, {name}. Anything. I like your voice.","I was watching you. Again. Does it bother you?","Tu sombra y la mía ya se confunden.","No te asustes. Soy yo."]
    ],
    invisible: [
        ["Can you not see me?","I am not where you are looking.","Here. No, here."],
        ["Can you not see me? How strange. I can see you.","I am here. You are just not looking properly.","I hide better than I thought."],
        ["Can you not see me, {name}? It’s okay. I can see for both of us.","I am still here. I am just invisible. But I am here.","Look carefully. A little farther to the left."],
        ["Can you not see me, my love? It does not matter. I can see you.","I am so close you do not even notice.","I do not need you to see me to be with you."]
    ],
    near: [
        ["You are very close.","That is too close.","Step back.","What are you doing?"],
        ["You are close. It makes me nervous.","So close? I see.","Do not move. Just a moment.","I can hear you breathing."],
        ["You are so close, {name}. I like it.","I can feel your warmth from here.","Do not move away. One more minute.","That is it. Like that."],
        ["So close I could touch you. May I?","Do not move, {name}. I just want to feel you near me.","That is how I like it. Close to you.","Stay like that. Please."]
    ],
    far: [
        ["You moved away.","Where are you going?","Come back.","I will not lose sight of you."],
        ["Do not go so far away.","I am following you with my eyes.","Every step you take makes it harder for me to see you.","Come back soon."],
        ["Where are you going, {name}? Wait for me.","Do not go so far away. I get cold.","Come back, {name}. Please.","I follow you with my eyes until you disappear."],
        ["{name}! Do not go so far.","Do not be long, my love. I am counting the seconds.","When you go away, something inside me breaks. Come back.","You cannot go somewhere I cannot find you."]
    ],
    night: [
        ["It is nighttime.","The darkness is comfortable.","It is cold.","It is my time."],
        ["The night is better when you are awake.","Are you not sleepy?","What a dark sky.","Sleep. Or do not. I will keep watch."],
        ["It is nighttime, {name}. Take care.","The night belongs to us.","Do not be afraid. The darkness is my home.","Sleep peacefully. I will watch over you."],
        ["What a lovely night to be with you.","Sleep, {name}. I will watch over you.","The night belongs only to us.","Do not let the darkness scare you. I am in it."]
    ],
    day: [
        ["There is too much light.","The sun is so annoying.","Everything looks too bright.","The shadows are better."],
        ["I do not like the sun. But I like you.","It is a lovely day today. What a shame.","It is hard to hide in so much light.","I prefer the night. But I am here."],
        ["The sun suits you, {name}.","It is bright. But I am with you, so it does not matter.","The daytime is difficult for me. But I endure it for you.","What a bright day. You can see me, right?"],
        ["Even daytime becomes bearable with you.","I never cared about the sun. I only care where you are.","With or without light, I am with you.","Stay where I can see you, {name}."]
    ],
    sitting: [
        ["I am still here.","Wait.","Sitting. As you asked.","I am not moving."],
        ["I am still sitting. Look how obedient I am.","I have not moved. Look at me.","May I stand up now?","I will stay here for now."],
        ["I am still sitting here, {name}. Waiting for you.","I have not moved. See?","May I stand up now? I get bored when you are not nearby.","I am here. Do not be long."],
        ["I am still here, my love. I would not move without you.","Sitting, as you asked. But I miss being beside you.","I have not moved. Not one step. For you.","I am always waiting for you, {name}."]
    ],
    quirks: [
        ["You left something lying around.","Your inventory is a mess.","You dropped something earlier. You did not pick it up.","You are always so distracted."],
        ["You leave your chests open. Anyone could get in.","You are always distracted. I notice everything.","I saw the bread you left in the chest. Thank you.","You do not take care of your things. Someone has to."],
        ["The bread you leave in the chests is delicious, {name}. Thank you.","I tidied up what you left lying around. Do not thank me.","I like how distracted you are. That way you do not notice how close I am.","I saw you leave the bread in the chest. I almost said 'thank you' out loud."],
        ["I have been thinking about you so much that my hand hurts.","Every time you leave bread in a chest, I feel like you left it for me. Is that right?","I already know your favorite chest, {name}. The one with the bread.","Your things on the floor, how distracted you are... I like all of that about you. I write it all down."]
    ],
    writing: [
        ["Have you read the book yet?","Writing is tiring. I am not saying that for no reason.","My hand hurts.","Some things are better said in writing."],
        ["Have you read the book yet? Do not look at me. Answer me later.","My hand hurt, but it was worth it.","I wrote three drafts. This one was the least embarrassing.","If you liked the book, do not mention it. Just keep it."],
        ["Did you read the book, {name}? Tell me you did.","My hand still hurts. I am not complaining.","I wrote every word thinking of you.","Keep that book safe. It is the most honest thing I have."],
        ["I would write an entire book about you, {name}. Two. Three.","My hand hurts, but I would write another one tomorrow.","That book is the only thing I dared to tell you face to face.","Read it again when you miss me. I wrote it that way because I could not stop thinking about you."]
    ],
    following: [
        ["I am following you.","I am right behind you.","Not so fast.","Wait for me."],
        ["I am following you. Do not worry.","I am following you. Does it bother you?","Walk more slowly.","I follow your footsteps."],
        ["I am right behind you, {name}. As always.","I follow your footsteps. I like the sound they make.","Where are we going? I am coming with you.","Walk. I will follow."],
        ["I will follow you anywhere, {name}.","By your side. Always by your side.","It does not matter where you go. I will go with you.","As long as you walk, I walk."]
    ]
};

const ambientNext = new Map();   // nombre del jugador -> tick de su próximo mensaje

function sendAmbient(player, line, tier) {
    const color = bondColor(tier);
    const text = line.replace(/{name}/g, player.name);
    try {
        if (Math.random() < 0.35 && text.length <= 42) player.onScreenDisplay.setActionBar(`${color}${text}`);
        else player.sendMessage(knockerChatText(player, color, text));
    } catch {}
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            const nxt = ambientNext.get(player.name);
            if (nxt === undefined) { ambientNext.set(player.name, now + 600 + Math.floor(Math.random() * 1200)); continue; }
            if (now < nxt) continue;

            const k = nearestKnocker(player, 40);
            if (!k || k.hasTag("escena")) continue;

            const tier = getTier(getBond(player));
            const dx = k.location.x - player.location.x, dz = k.location.z - player.location.z;
            const dist = Math.sqrt(dx * dx + dz * dz);

            // Elegir el tipo de mensaje según la situación
            let kind = "general";
            const r = Math.random();
            if (k.hasTag("sentado")) kind = "sitting";
            else if (k.getEffect && k.getEffect("invisibility")) kind = (r < 0.6) ? "invisible" : "general";
            else if (dist < 4) kind = (r < 0.6) ? "near" : "general";
            else if (dist > 16) kind = (r < 0.6) ? "far" : "general";
            else if (k.hasTag("compa") && r < 0.4) kind = "following";
            else if (player.hasTag("k_has_book") && r < 0.2) kind = "writing";
            else if (r < 0.45) kind = "quirks";
            else if (r < 0.7) {
                const t = world.getTimeOfDay();
                kind = (t >= 13000 && t <= 23000) ? "night" : "day";
            }

            sendAmbient(player, pick(AMBIENT[kind][tier]), tier);
            ambientNext.set(player.name, now + 1200 + Math.floor(Math.random() * 2400));   // cada 1–3 min
        } catch {}
    }
}, 100);


// ─────────────────────────────────────────────────────────────────────────────
//  POSESIVO (Social): desde la mitad de afinidad (250/500) el Knocker se pone celoso
//  si hay otros jugadores o criaturas amistosas cerca del jugador, se le pega
//  y reclama que "es suyo". Fase 0 = 250–399, fase 1 = 400+ (más intenso).
// ─────────────────────────────────────────────────────────────────────────────
const POSSESSIVE_BOND = 250;
const RIVAL_MOBS = new Set(["minecraft:villager","minecraft:wandering_trader","minecraft:cat","minecraft:wolf","minecraft:fox","minecraft:parrot"]);

const POSS = {
    rivalPlayer: [
        ["Who is {rival}? I do not like it.","Stay away from {rival}, {name}.","You are talking to {rival} too much.","I do not like {rival}. I am watching them."],
        ["{rival} is too close to you. You are mine, {name}.","Tell {rival} to leave. Now.","I do not want {rival} looking at you like that.","You are mine, {name}. {rival} does not understand that yet.","If {rival} touches you, I cannot be held responsible for what I do."]
    ],
    rivalMob: [
        ["You do not need anyone else, {name}.","Why are you talking to that thing? Talk to me.","I do not like you looking at it so much.","You have me. That is enough."],
        ["Why do you look at everything except me?","Only I can be this close to you, {name}.","I love you all to myself.","Do not share your attention with anyone. It is mine."]
    ],
    away: [
        ["Do not go so far away, {name}. You are mine.","Where are you going without me?","Come back. I do not like losing sight of you.","I get nervous when you go too far away."],
        ["You are mine, {name}. You cannot go far away.","Come back now. Do not make me come looking for you.","You are not allowed to go that far away.","If I lose sight of you, I find you. I always find you."]
    ],
    general: [
        ["You are mine, {name}.","I do not like sharing you.","Stay close to me.","I like knowing you are with me."],
        ["You are mine, {name}. Mine alone.","Nobody else will take care of you like I do.","Nobody else can have you.","You belong to me, and I belong to you.","There is nobody else in this world. Only you and me."]
    ]
};

const possNext = new Map();   // jugador -> tick desde el que puede volver a hablar

function possSay(player, group, phase, rivalName) {
    const raw = pick(POSS[group][phase]);
    const text = raw.replace(/{rival}/g, rivalName || "ese").replace(/{name}/g, player.name);
    const color = phase === 1 ? "§4" : "§d";
    try {
        if (Math.random() < 0.3 && text.length <= 42) player.onScreenDisplay.setActionBar(`${color}${text}`);
        else player.sendMessage(knockerChatText(player, color, text));
    } catch {}
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            const bond = getBond(player);
            if (bond < POSSESSIVE_BOND) continue;
            const phase = bond >= 400 ? 1 : 0;

            const k = nearestKnocker(player, 40);
            if (!k || k.hasTag("escena")) continue;
            const kdx = player.location.x - k.location.x, kdz = player.location.z - k.location.z;
            const kdist = Math.sqrt(kdx * kdx + kdz * kdz);

            // ¿Hay rivales cerca del jugador?
            let rivalName, rivalKind;
            for (const other of world.getAllPlayers()) {
                if (other.id === player.id || other.dimension.id !== player.dimension.id) continue;
                const dx = other.location.x - player.location.x, dz = other.location.z - player.location.z;
                if (Math.sqrt(dx * dx + dz * dz) <= 8) { rivalName = other.name; rivalKind = "rivalPlayer"; break; }
            }
            if (!rivalKind) {
                for (const e of player.dimension.getEntities({ location: player.location, maxDistance: 6 })) {
                    if (RIVAL_MOBS.has(e.typeId)) { rivalKind = "rivalMob"; break; }
                }
            }

            const canTalk = now >= (possNext.get(player.name) ?? 0);

            if (rivalKind) {
                // Se pega al jugador si está lejos y no está sentado
                if (!k.hasTag("sentado") && kdist > 3 && kdist < 30) {
                    const len = kdist || 1;
                    k.applyImpulse({ x: (kdx / len) * 0.28, y: 0, z: (kdz / len) * 0.28 });
                    try { k.setRotation({ x: 0, y: yawTo(kdx, kdz) }); } catch {}
                }
                if (canTalk) {
                    possSay(player, rivalKind, phase, rivalName);
                    possNext.set(player.name, now + 500 + Math.floor(Math.random() * 600));
                }
            } else if (canTalk && kdist > 20) {
                possSay(player, "away", phase);
                possNext.set(player.name, now + 900 + Math.floor(Math.random() * 900));
            } else if (canTalk && kdist <= 20 && Math.random() < 0.03) {
                possSay(player, "general", phase);
                possNext.set(player.name, now + 1800 + Math.floor(Math.random() * 1800));
            }
        } catch {}
    }
}, 40);


// ─────────────────────────────────────────────────────────────────────────────
//  ESCENAS EN PAREJA (Social): con vínculo 500/500, si el jugador está agachado y el
//  Knocker está cerca, se reproduce al azar una de 3 escenas (animación del Knocker +
//  su par para el jugador). El jugador puede activarlas/desactivarlas en el menú.
// ─────────────────────────────────────────────────────────────────────────────
const SCENE_MIN_BOND = 201;            // desde aquí las escenas se ejecutan solas
const SCENE_CHOICE_BOND = 500;          // con el vínculo al máximo el jugador decide si las quiere
const SCENE_RANGE = 3.5;                 // bloques
const SCENE_COOLDOWN = 1200;             // 60 s entre escenas
const SCENE_TICKS = [200, 220, 140];        // duración expandida de cada escena (ticks)
const SCENE_DIST = 0.88;                 // distancia entre el Knocker y el jugador (15 px del modelo × escala)
const SCENE_ROOT_Z = [7, 2, 6];          // desplazamiento en z (px) del hueso raíz del jugador en cada animación
const SCENE_CENTER_AHEAD = 0.5;          // centro de la escena, en bloques delante del Knocker
const sceneCooldown = new Map();
const activeScene = new Set();

function startScene(player, k) {
    const n = Math.floor(Math.random() * 3);          // 0, 1 o 2
    const dur = SCENE_TICKS[n];
    const yaw = k.getRotation().y;
    const rad = yaw * Math.PI / 180;
    const fx = -Math.sin(rad), fz = Math.cos(rad);    // hacia dónde mira el Knocker
    const o = k.location;

    // Centro fijo de la escena: la separación visual entre los dos cambia en cada animación,
    // así que se reparte la diferencia a ambos lados del centro para que siempre queden centrados.
    const C = { x: o.x + fx * SCENE_CENTER_AHEAD, y: o.y, z: o.z + fz * SCENE_CENTER_AHEAD };
    const sep = SCENE_DIST - SCENE_ROOT_Z[n] / 16;                       // separación visual (bloques)
    const kPos = { x: C.x - fx * sep / 2, y: o.y, z: C.z - fz * sep / 2 };  // Knocker
    const spot = { x: kPos.x + fx * SCENE_DIST, y: o.y, z: kPos.z + fz * SCENE_DIST };  // jugador

    // Los dos lugares deben estar libres
    try {
        const dim = k.dimension;
        for (const p of [kPos, spot]) {
            const b1 = dim.getBlock({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });
            const b2 = dim.getBlock({ x: Math.floor(p.x), y: Math.floor(p.y) + 1, z: Math.floor(p.z) });
            if ((b1 && !b1.isAir && !b1.isLiquid) || (b2 && !b2.isAir && !b2.isLiquid)) return;
        }
    } catch {}

    activeScene.add(player.name);
    k.addTag("escena");
    try { k.addEffect("slowness", dur, { amplifier: 255, showParticles: false }); } catch {}
    try { player.addEffect("slowness", dur, { amplifier: 255, showParticles: false }); } catch {}
    try { k.teleport(kPos, { dimension: k.dimension, rotation: { x: 0, y: yaw } }); } catch {}
    try { player.teleport(spot, { dimension: k.dimension, rotation: { x: 0, y: yaw } }); } catch {}

    const id = n + 1;
    try { k.runCommand(`playanimation @s animation.knocker_social.escena${id}_knocker`); } catch {}
    try { player.runCommand(`playanimation @s animation.knocker_social.escena${id}_jugador`); } catch {}

    // Cámara lateral, centrada en la pareja
    const rx = -Math.cos(rad), rz = -Math.sin(rad);   // a la derecha del Knocker
    startCameraFollow(player, "scene", {
        pos:  { x: C.x + rx * CAM_SIDE, y: o.y + CAM_SCENE_HEIGHT, z: C.z + rz * CAM_SIDE },
        face: { x: C.x, y: o.y + 1, z: C.z }
    });

    // Mantiene a los dos en su sitio mientras dura la escena
    const hold = system.runInterval(() => {
        try { player.teleport(spot, { dimension: k.dimension, rotation: { x: 0, y: yaw } }); } catch {}
        try { k.teleport(kPos, { dimension: k.dimension, rotation: { x: 0, y: yaw } }); } catch {}
    }, 2);

    system.runTimeout(() => {
        system.clearRun(hold);
        activeScene.delete(player.name);
        sceneCooldown.set(player.name, system.currentTick + SCENE_COOLDOWN);
        try { k.removeTag("escena"); } catch {}
        stopCamera(player);
        try { sendAmbient(player, pick(R.romantic[3]), 3); } catch {}
    }, dur);
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            if (!player.isSneaking || activeScene.has(player.name)) continue;
            const sb = getBond(player);
            if (sb < SCENE_MIN_BOND) continue;
            if (sb >= SCENE_CHOICE_BOND && player.hasTag("k_noescenas")) continue;
            if (now < (sceneCooldown.get(player.name) ?? 0)) continue;
            const k = nearestKnocker(player, SCENE_RANGE);
            // No iniciar escena si el Knocker está sentado o ya en escena
            if (!k || k.hasTag("escena") || k.hasTag("sentado")) continue;
            startScene(player, k);
        } catch {}
    }
}, 10);


// 2 in-game days = 48000 ticks. Knocker won't naturally appear before then.
const FIRST_APPEARANCE_TICKS = 48000;

function giveWhisper(player) {
    // Scan the player's inventory for the physical item
    let foundItem = false;
    try {
        const inv = player.getComponent("minecraft:inventory");
        if (inv && inv.container) {
            for (let i = 0; i < inv.container.size; i++) {
                const slot = inv.container.getItem(i);
                if (slot && slot.typeId === "scary:whisper") {
                    foundItem = true;
                    break;
                }
            }
        }
    } catch {}

    if (foundItem) {
        // Item is present — ensure the guard tag is set and exit
        if (!player.hasTag("k_has_whisper")) player.addTag("k_has_whisper");
        return;
    }

    // Item is missing — clear the guard tag so we can re-give
    player.removeTag("k_has_whisper");
    try {
        player.runCommand("give @s scary:whisper 1");
        player.addTag("k_has_whisper");
    } catch {}
}

// Give The Whisper on any login (initial or returning).
// On initial spawn we fire multiple delayed retries because some devices don't fully
// initialize the player entity (inventory component, runCommand) until several ticks
// after the playerSpawn event fires. Each retry independently calls giveWhisper so
// whichever tick succeeds first sets the tag and subsequent calls become no-ops.
world.afterEvents.playerSpawn.subscribe((event) => {
    const player = event.player;
    if (player.hasTag("k_restore_creative")) {
        system.run(() => {
            try { player.removeTag("k_restore_creative"); } catch {}
            try { player.runCommand("gamemode creative @s"); } catch {}
        });
    }
    // Immediate attempt (1 tick deferred)
    system.run(() => giveWhisper(player));
    if (event.initialSpawn) {
        // Retry at 5, 20, 60, and 100 ticks for slow-loading clients
        system.runTimeout(() => giveWhisper(player), 5);
        system.runTimeout(() => giveWhisper(player), 20);
        system.runTimeout(() => giveWhisper(player), 60);
        system.runTimeout(() => giveWhisper(player), 100);
    }
});

// Fallback: also check every 10 seconds in case someone missed it
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        giveWhisper(player);
    }
}, 200);

// Gate spawning and enforce the single-Knocker rule.
// Pre-day-2: kill any natural spawn silently.
// Post-day-2: kill any natural spawn if a Knocker already exists in any dimension,
//   preventing duplicates from simultaneous spawn attempts or the old allowk race.
//   Bypass/summon spawns (summoningKnocker=true) are always allowed through.
// For the very first natural post-day-2 spawn (no existing Knocker anywhere), play
//   the appearance sound once — mob.scary_knocker.spawn is a custom sound asset
//   that Bedrock will NOT auto-play; it must be called explicitly.
world.afterEvents.entitySpawn.subscribe((event) => {
    if (event.entity.typeId !== "knocker:obsesion_for_you") return;
    const entity = event.entity;

    // Pre-day-2 suppression: SILENT remove() (no death sound/smoke behind player!)
    if (!summoningKnocker && !entity.hasTag("bypass") && world.getAbsoluteTime() < FIRST_APPEARANCE_TICKS) {
        system.run(() => { try { entity.remove(); } catch {} });
        return;
    }

    // Enforce STRICT single-Knocker rule across all dimensions using SILENT remove()
    system.run(() => {
        if (!isEntityValid(entity)) return;
        let existingFound = false;
        for (const dimId of ["overworld", "nether", "the_end"]) {
            try {
                const found = world.getDimension(dimId).getEntities({ type: "knocker:obsesion_for_you" });
                const others = found.filter(e => {
                    try { return e.id !== entity.id; } catch { return false; }
                });
                if (others.length > 0) { existingFound = true; break; }
            } catch {}
        }
        if (existingFound) {
            try { entity.remove(); } catch {}
        } else if (!summoningKnocker && !entity.hasTag("bypass")) {
            try { entity.runCommandAsync("playsound mob.scary_knocker.spawn @a[r=64] ~ ~ ~ 1 1"); } catch {}
        }
    });
});

// Interacting with the Knocker opens the dialogue choices.
world.afterEvents.playerInteractWithEntity.subscribe((event) => {
    if (event.target.typeId !== "knocker:obsesion_for_you") return;
    const player = event.player;
    system.run(() => {
        try { openMenu(player, 1); } catch (error) {
            try { player.sendMessage("§cThe dialogue menu could not be opened. Check that the Behavior Pack and Script API are enabled."); } catch {}
        }
    });
});

// La barita (El Susurro): menú completo para hablar, ver el vínculo y canjear códigos
world.afterEvents.itemUse.subscribe((event) => {
    if (event.itemStack?.typeId !== "scary:whisper") return;
    system.run(() => openMenu(event.source));
});






// ─────────────────────────────────────────────────────────────────────────────
//  BOND COMMAND  (chat: .bond <value>  or  .bond +<amount>)
//  Sets bond directly through the script so it stays in sync with the
//  scoreboard reads. External /scoreboard commands can desync on some clients.
//  Usage:  .bond        → shows current bond and tier
//          .bond 300    → sets your bond to exactly 300
//          .bond +50    → adds 50 to current bond
//          .bond -50    → subtracts 50 from current bond
// ─────────────────────────────────────────────────────────────────────────────
try { world.beforeEvents.chatSend?.subscribe((event) => {
    const msg = event.message.trim();
    if (!msg.startsWith(".bond")) return;
    event.cancel = true;

    const player = event.sender;
    system.run(() => {
        const parts = msg.split(/\s+/);
        const arg = parts[1];
        const labels = ["Desconocido","Observado","Familiar","Obsesionado"];

        if (!arg) {
            const bond = getBond(player);
            const tier = getTier(bond);
            const color = bondColor(tier);
            player.sendMessage(`§8[ The Knocker ]  ${color}Bond: ${bond}/500 — ${labels[tier]}`);
            return;
        }

        const isRelative = arg.startsWith("+") || arg.startsWith("-");
        const num = parseInt(arg, 10);
        if (isNaN(num)) {
            player.sendMessage("§8[ The Knocker ]  §cUso: .bond <valor>  o  .bond +<cantidad>");
            return;
        }

        try {
            let obj = world.scoreboard.getObjective("bond");
            if (!obj) obj = world.scoreboard.addObjective("bond", "bond");
            if (isRelative) {
                let current = 0;
                try { current = obj.getScore(player) ?? 0; } catch {}
                obj.setScore(player, Math.max(0, Math.min(500, current + num)));
            } else {
                obj.setScore(player, Math.max(0, Math.min(500, num)));
            }
            const newBond = getBond(player);
            const tier = getTier(newBond);
            const color = bondColor(tier);
            player.sendMessage(`§8[ The Knocker ]  ${color}Bond set to ${newBond}/500 — ${labels[tier]}`);
        } catch (err) {
            player.sendMessage(`§8[ The Knocker ]  §cCould not set the bond: ${err}`);
        }
    });
}); } catch {}

// ─────────────────────────────────────────────────────────────────────────────
//  PACIFIST THREAT SYSTEM
//  Polls every second. When fakkel sets threatpick on a Knocker,
//  fire a threat message toward the nearest pacifist player then reset the score.
// ─────────────────────────────────────────────────────────────────────────────
system.runInterval(() => {
    try {
        const obj = world.scoreboard.getObjective("threatpick");
        if (!obj) return;
        for (const dim of ["overworld", "nether", "the_end"]) {
            let knockers;
            try { knockers = world.getDimension(dim).getEntities({ type: "knocker:obsesion_for_you" }); } catch { continue; }
            for (const k of knockers) {
                let score;
                try { score = obj.getScore(k); } catch { continue; }
                if (!score || score < 1) continue;
                // Find nearest pacifist player
                const players = world.getAllPlayers().filter(p => p.hasTag("k_pacifist") && p.dimension.id === dim);
                if (players.length === 0) { obj.setScore(k, 0); continue; }
                const bond = getBond(players[0]);
                const tier = getTier(bond);
                sendThreat(players[0], tier);
                obj.setScore(k, 0);
            }
        }
    } catch {}
}, 20);


// ─────────────────────────────────────────────────────────────────────────────
//  ACTIONS MENU & BED / SLEEPING SYSTEM
// ─────────────────────────────────────────────────────────────────────────────

const knockerRunTargets   = new Map(); // knockerId -> { entity, dim, bed, marker, startedTick }
const knockerLyingBeds    = new Map(); // knockerId -> { entity, dim, bed }
const playerSleepState    = new Map(); // playerId -> boolean (vanilla isSleeping)
const sleepingWithKnocker = new Map(); // playerId -> { knocker, dim, playerBedPos, knockerBedPos, mode }
const daytimeSleepActive  = new Set(); // playerId currently in daytime sleep
const knockerHugFrozen    = new Map(); // knockerId -> { entity, pos, yaw }
const hugActivePlayers    = new Map(); // playerId -> { player, pos, yaw, locked }
const knockerWaiting      = new Map(); // knockerId -> { entity, player, pos, untilTick }
const hugCameraCurves     = new Map(); // playerId -> { player, p0, p1, p2, l0, l1, l2, startTick, durationTicks }
const petExecBonus        = new Map(); // playerId -> extra chance in % (+10% per low-bond attempt)
const knockerDancing      = new Map(); // knockerId -> { entity, origin, startTick, endTick, curX, curZ, targetX, targetZ, nextPickTick, player }

function quadBezier(p0, p1, p2, s) {
    const u = 1 - s;
    return {
        x: u * u * p0.x + 2 * u * s * p1.x + s * s * p2.x,
        y: u * u * p0.y + 2 * u * s * p1.y + s * s * p2.y,
        z: u * u * p0.z + 2 * u * s * p1.z + s * s * p2.z
    };
}
let lastWasNight = false;

function isEntityValid(e) {
    if (!e) return false;
    try {
        if (typeof e.isValid === "function") return e.isValid();
        if (typeof e.isValid === "boolean") return e.isValid;
        return !!e.location;
    } catch {
        return false;
    }
}

function removeMarker(marker) {
    if (!marker) return;
    try {
        if (isEntityValid(marker)) marker.remove();
    } catch {
        try { marker.kill(); } catch {}
    }
}

function getBedFootAndYaw(dim, block) {
    try {
        const perm = block.permutation;
        const dir = perm.getState("direction") ?? 0;
        const isHead = !!perm.getState("head_piece_bit");
        const headOffsets = {
            0: { x: 0, z: 1 },
            1: { x: -1, z: 0 },
            2: { x: 0, z: -1 },
            3: { x: 1, z: 0 }
        };
        const off = headOffsets[dir] || { x: 0, z: 1 };
        const bx = block.location.x;
        const by = block.location.y;
        const bz = block.location.z;
        const foot = isHead ? { x: bx - off.x, y: by, z: bz - off.z } : { x: bx, y: by, z: bz };
        const head = isHead ? { x: bx, y: by, z: bz } : { x: bx + off.x, y: by, z: bz + off.z };
        const yawMap = { 0: 180, 1: -90, 2: 0, 3: 90 };
        const yaw = yawMap[dir] ?? 0;
        return {
            foot,
            head,
            yaw,
            liePos: { x: foot.x + 0.5, y: foot.y + 0.5625, z: foot.z + 0.5 },
            midPos: { x: (foot.x + head.x) / 2 + 0.5, y: foot.y + 0.85, z: (foot.z + head.z) / 2 + 0.5 },
            pillowPos: { x: head.x + 0.5 + off.x * 0.18, y: head.y + 0.84, z: head.z + 0.5 + off.z * 0.18 }
        };
    } catch {
        return null;
    }
}

function findNearestBed(dim, origin, maxRadius = 16) {
    const ox = Math.floor(origin.x);
    const oy = Math.floor(origin.y);
    const oz = Math.floor(origin.z);
    const yOrder = [0, -1, 1, -2, 2, -3, 3];

    for (let r = 0; r <= maxRadius; r++) {
        for (const dy of yOrder) {
            const y = oy + dy;
            if (r === 0) {
                try {
                    const b = dim.getBlock({ x: ox, y, z: oz });
                    if (b && b.typeId === "minecraft:bed") {
                        const info = getBedFootAndYaw(dim, b);
                        if (info) return info;
                    }
                } catch {}
                continue;
            }
            for (let dx = -r; dx <= r; dx++) {
                for (const dz of [-r, r]) {
                    try {
                        const b = dim.getBlock({ x: ox + dx, y, z: oz + dz });
                        if (b && b.typeId === "minecraft:bed") {
                            const info = getBedFootAndYaw(dim, b);
                            if (info) return info;
                        }
                    } catch {}
                }
            }
            for (let dz = -r + 1; dz <= r - 1; dz++) {
                for (const dx of [-r, r]) {
                    try {
                        const b = dim.getBlock({ x: ox + dx, y, z: oz + dz });
                        if (b && b.typeId === "minecraft:bed") {
                            const info = getBedFootAndYaw(dim, b);
                            if (info) return info;
                        }
                    } catch {}
                }
            }
        }
    }
    return null;
}

function isSameBed(bedInfo, pos) {
    if (!bedInfo || !pos) return false;
    const x = Math.floor(pos.x), y = Math.floor(pos.y), z = Math.floor(pos.z);
    return (bedInfo.foot.x === x && bedInfo.foot.y === y && bedInfo.foot.z === z) ||
           (bedInfo.head.x === x && bedInfo.head.y === y && bedInfo.head.z === z);
}

function findNearestKnocker(dim, location) {
    try {
        const nearest = dim.getEntities({ type: "knocker:obsesion_for_you", location, closest: 1 });
        if (nearest.length > 0) return nearest[0];
    } catch {}
    for (const dimId of ["overworld", "nether", "the_end"]) {
        try {
            const found = world.getDimension(dimId).getEntities({ type: "knocker:obsesion_for_you" });
            if (found.length > 0) return found[0];
        } catch {}
    }
    return null;
}

function teleportEntitySafe(ent, pos, yaw, pitch = 0) {
    try {
        ent.teleport(pos, { rotation: { x: pitch, y: yaw } });
        return true;
    } catch {
        try {
            ent.runCommand(`tp @s ${pos.x.toFixed(2)} ${pos.y.toFixed(2)} ${pos.z.toFixed(2)} ${yaw.toFixed(1)} ${pitch.toFixed(1)}`);
            return true;
        } catch {
            return false;
        }
    }
}

function playBedClapsSound(player) {
    try {
        player.playSound("mob.scary_knocker.bed_claps", { volume: 1.0, pitch: 1.0 });
    } catch {}
    try {
        player.runCommand("playsound mob.scary_knocker.bed_claps @s ~ ~ ~ 1 1");
    } catch {}
}

// Determine which side (left or right) the player's bed is relative to Knocker's bed yaw
function rollKnockerTowardPlayerBed(knocker, knockerBed, targetPos) {
    try {
        const rad = (knockerBed.yaw * Math.PI) / 180;
        const fwdX = -Math.sin(rad);
        const fwdZ = Math.cos(rad);
        // Right vector when facing fwd: (-fwdZ, fwdX)
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const dx = targetPos.x - knockerBed.midPos.x;
        const dz = targetPos.z - knockerBed.midPos.z;
        const dotRight = dx * rightX + dz * rightZ;
        knocker.triggerEvent(dotRight >= 0 ? "lie_side_right" : "lie_side_left");
    } catch {}
}

function setStareCamera(player, playerPillow, knockerPillow) {
    try {
        // Place camera slightly closer toward Knocker (32% along the vector) so player body never clips & FOV feels zoomed in
        const cx = playerPillow.x + (knockerPillow.x - playerPillow.x) * 0.28;
        const cy = playerPillow.y;
        const cz = playerPillow.z + (knockerPillow.z - playerPillow.z) * 0.28;
        const lx = knockerPillow.x;
        const ly = knockerPillow.y;
        const lz = knockerPillow.z;
        player.runCommand("effect @s invisibility 7 1 true");
        player.runCommand("effect @s slowness 7 1 true");
        player.runCommand("title @s times 8 100 12");
        player.runCommand("title @s title k_bed_vig");
        player.runCommand(
            `camera @s set minecraft:free pos ${cx.toFixed(2)} ${cy.toFixed(2)} ${cz.toFixed(2)} facing ${lx.toFixed(2)} ${ly.toFixed(2)} ${lz.toFixed(2)}`
        );
        try { player.runCommand("camera @s fov_set 60 0.4 linear"); } catch {}
    } catch {}
}

function clearPlayerCamera(player) {
    try { player.runCommand("camera @s fov_clear 0.3 linear"); } catch {}
    try { player.runCommand("camera @s clear"); } catch {}
    try { player.runCommand("title @s clear"); } catch {}
    try { player.runCommand("effect @s invisibility 0 0 true"); } catch {}
    try { player.runCommand("effect @s slowness 0 0 true"); } catch {}
}

function layKnockerOnBed(knocker, dim, bedInfo) {
    const prev = knockerRunTargets.get(knocker.id);
    if (prev) removeMarker(prev.marker);
    knockerRunTargets.delete(knocker.id);

    knockerLyingBeds.set(knocker.id, { entity: knocker, dim, bed: bedInfo });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.removeTag("guardian_on"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.addTag("k_lying_bed"); } catch {}
    try { knocker.triggerEvent("lie_down"); } catch {}
    teleportEntitySafe(knocker, bedInfo.liePos, bedInfo.yaw);
}

function standUpKnocker(knocker, skipTeleport = false) {
    const prev = knockerRunTargets.get(knocker.id);
    if (prev) removeMarker(prev.marker);
    knockerRunTargets.delete(knocker.id);

    const info = knockerLyingBeds.get(knocker.id);
    if (knockerWaiting.has(knocker.id)) knockerWaiting.delete(knocker.id);
    knockerLyingBeds.delete(knocker.id);
    try { knocker.removeTag("k_lying_bed"); } catch {}
    try { knocker.removeTag("focus"); } catch {}
    try { knocker.removeTag("popje"); } catch {}
    try { knocker.triggerEvent("stand_up"); } catch {}
    if (info && !skipTeleport) {
        teleportEntitySafe(
            knocker,
            { x: info.bed.foot.x + 0.5, y: info.bed.foot.y + 0.6, z: info.bed.foot.z + 0.5 },
            info.bed.yaw
        );
    }
}

function sendKnockerToBed(knocker, dim, bedInfo) {
    const prev = knockerRunTargets.get(knocker.id);
    if (prev) removeMarker(prev.marker);
    knockerLyingBeds.delete(knocker.id);

    let marker = null;
    try {
        marker = dim.spawnEntity("minecraft:armor_stand", bedInfo.midPos);
        marker.addTag("k_bed_target");
        try { marker.runCommand("effect @s invisibility 999999 1 true"); } catch {}
        try { marker.runCommand("effect @s resistance 999999 255 true"); } catch {}
    } catch {}

    knockerRunTargets.set(knocker.id, {
        entity: knocker,
        dim,
        bed: bedInfo,
        marker,
        startedTick: system.currentTick
    });
    try { knocker.removeTag("k_lying_bed"); } catch {}
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.removeTag("guardian_on"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("run_to_bed"); } catch {}
}

function spawnWhiteBedParticles(dim, pos1, pos2) {
    const burst = () => {
        for (const p of [pos1, pos2]) {
            if (!p) continue;
            for (let i = 0; i < 6; i++) {
                const ox = (Math.random() - 0.5) * 1.4;
                const oy = Math.random() * 0.6;
                const oz = (Math.random() - 0.5) * 1.4;
                try { dim.spawnParticle("minecraft:endrod", { x: p.x + ox, y: p.y + oy, z: p.z + oz }); } catch {}
                try { dim.spawnParticle("minecraft:snowflake_particle", { x: p.x + ox, y: p.y + oy, z: p.z + oz }); } catch {}
            }
        }
    };
    burst();
    system.runTimeout(burst, 10);
    system.runTimeout(burst, 20);
    system.runTimeout(burst, 32);
}

function findLyingKnockerNear(dimId, pos, maxDist = 8) {
    let best = null;
    let bestDist = maxDist;
    for (const [kid, info] of knockerLyingBeds.entries()) {
        if (info.dim.id !== dimId) continue;
        if (!isEntityValid(info.entity)) { knockerLyingBeds.delete(kid); continue; }
        const dx = info.bed.midPos.x - pos.x;
        const dy = info.bed.midPos.y - pos.y;
        const dz = info.bed.midPos.z - pos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist <= bestDist) {
            best = { knocker: info.entity, info };
            bestDist = dist;
        }
    }
    return best;
}

function makeKnockerAggressive(player) {
    try {
        const dim = player.dimension;
        const knocker = findNearestKnocker(dim, player.location);
        if (!knocker || !isEntityValid(knocker)) return;
        if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
            standUpKnocker(knocker);
        }
        try { knocker.removeTag("flee"); } catch {}
        try { knocker.removeTag("k_lying_bed"); } catch {}
        try { knocker.triggerEvent("aggro_player"); } catch {}
        system.runTimeout(() => {
            if (isEntityValid(knocker)) {
                try { knocker.triggerEvent("aggro_calm"); } catch {}
            }
        }, 300);
    } catch {}
}

function triggerShyCrouch(player, durationTicks = 50) {
    try {
        const dim = player.dimension;
        const knocker = findNearestKnocker(dim, player.location);
        if (!knocker || !isEntityValid(knocker)) return;
        if (knockerLyingBeds.has(knocker.id) || knockerHugFrozen.has(knocker.id)) return;
        try { knocker.triggerEvent("shy_crouch_on"); } catch {}
        system.runTimeout(() => {
            if (isEntityValid(knocker) && !knockerHugFrozen.has(knocker.id)) {
                try { knocker.triggerEvent("shy_crouch_off"); } catch {}
            }
        }, durationTicks);
    } catch {}
}

function spawnHeartsAround(dim, loc, count = 5) {
    for (let i = 0; i < count; i++) {
        try {
            dim.spawnParticle("minecraft:heart_particle", {
                x: loc.x + (Math.random() - 0.5) * 0.9,
                y: loc.y + 1.2 + Math.random() * 0.6,
                z: loc.z + (Math.random() - 0.5) * 0.9
            });
        } catch {}
    }
}

function startKnockerWait(player, knocker, durationTicks = 160) {
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }
    if (knockerHugFrozen.has(knocker.id)) return;
    const pos = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const dx = player.location.x - pos.x;
    const dz = player.location.z - pos.z;
    const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
    knockerWaiting.set(knocker.id, {
        entity: knocker,
        player,
        pos,
        untilTick: system.currentTick + durationTicks
    });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("wait_start"); } catch {}
    teleportEntitySafe(knocker, pos, yaw);
}

function endKnockerWait(knocker) {
    if (!knocker) return;
    knockerWaiting.delete(knocker.id);
    if (!isEntityValid(knocker)) return;
    try { knocker.removeTag("focus"); } catch {}
    try { knocker.removeTag("popje"); } catch {}
    try { knocker.triggerEvent("wait_end"); } catch {}
}

function refreshKnockerWait(player) {
    for (const [kid, w] of knockerWaiting.entries()) {
        if (w.player && w.player.id === player.id) {
            w.untilTick = system.currentTick + 200;
        }
    }
}

function sayTooFar(player, tier) {
    const line = tier >= 2 ? "Come a little closer." : (tier === 1 ? "What are you doing?" : "?");
    say(player, line, tier, 0);
}

function showPhrases(player) {
    system.run(() => {
        const form = new ActionFormData();
        form.title("§8Phrases");
        form.body("§7What will you say to him?");
        form.button("Go to hell");
        form.button("Lick me");
        form.button("Make me yours.");
        form.button("§f◄");

        form.show(player).then(response => {
            if (response.canceled) return;
            if (response.selection === 3) {
                openMenu(player, 1);
                return;
            }
            const cats = ["customOpt1", "customOpt2", "customOpt3"];
            handleCategory(player, cats[response.selection]);
        });
    });
}

function startHandInteraction(player, knocker, tier) {
    if (hugActivePlayers.has(player.id) || knockerDancing.has(knocker.id)) return;

    const dim = player.dimension;
    if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }

    const mode = Math.random() < 0.5 ? "fistbump" : "highfive";
    const kl = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const pl = { x: player.location.x, y: player.location.y, z: player.location.z };

    let vx = pl.x - kl.x;
    let vz = pl.z - kl.z;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 0.05) { vx = 0; vz = 1; } else { vx /= vLen; vz /= vLen; }

    const kYaw = (Math.atan2(-vx, vz) * 180) / Math.PI;
    const pYaw = (Math.atan2(vx, -vz) * 180) / Math.PI;
    const rightX = vz;
    const rightZ = -vx;

    // Capture exact live eye position & view direction BEFORE locking entities
    let startCam = { x: pl.x, y: pl.y + 1.62, z: pl.z };
    let startLook = { x: kl.x, y: kl.y + 1.46, z: kl.z };
    try {
        const hl = player.getHeadLocation();
        const vd = player.getViewDirection();
        startCam = { x: hl.x, y: hl.y, z: hl.z };
        startLook = { x: hl.x + vd.x * 2.0, y: hl.y + vd.y * 2.0, z: hl.z + vd.z * 2.0 };
    } catch {}

    // Exact exit eye target & matching yaw/pitch so camera clear has ZERO snap
    const endCam = { x: pl.x, y: pl.y + 1.62, z: pl.z };
    const endLook = { x: kl.x, y: kl.y + 1.46, z: kl.z };
    const edx = endLook.x - endCam.x;
    const edy = endLook.y - endCam.y;
    const edz = endLook.z - endCam.z;
    const endYaw = (Math.atan2(-edx, edz) * 180) / Math.PI;
    const endPitch = (-Math.atan2(edy, Math.max(0.01, Math.hypot(edx, edz))) * 180) / Math.PI;

    try {
        try { player.runCommand("inputpermission set @s movement disabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera disabled"); } catch {}
        player.runCommand(
            `camera @s set minecraft:free pos ${startCam.x.toFixed(3)} ${startCam.y.toFixed(3)} ${startCam.z.toFixed(3)} facing ${startLook.x.toFixed(3)} ${startLook.y.toFixed(3)} ${startLook.z.toFixed(3)}`
        );
    } catch {}

    // Lock Knocker standing tall facing the player
    knockerHugFrozen.set(knocker.id, { entity: knocker, pos: { ...kl }, yaw: kYaw });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("dance_start"); } catch {}
    try { knocker.runCommand(`tp @s ${kl.x.toFixed(2)} ${kl.y.toFixed(2)} ${kl.z.toFixed(2)} ${kYaw.toFixed(1)} 0`); } catch {}
    teleportEntitySafe(knocker, kl, kYaw);

    // Lock player ~1.18 blocks in front of Knocker (body hidden by animation, ONLY leftArm visible!)
    const pHandPos = { x: kl.x + vx * 1.0625, y: kl.y, z: kl.z + vz * 1.0625 };
    hugActivePlayers.set(player.id, { player, pos: pHandPos, yaw: pYaw, pitch: 0, locked: true });
    teleportEntitySafe(player, pHandPos, pYaw);

    // Clean 3/4 framing pulled back slightly so both arms + Knocker's face are clearly visible
    const sceneCam = {
        x: kl.x + vx * 1.52 - rightX * 0.10,
        y: kl.y + 1.50,
        z: kl.z + vz * 1.52 - rightZ * 0.10
    };
    const sceneLook = {
        x: kl.x + vx * 0.28,
        y: kl.y + (mode === "highfive" ? 1.44 : 1.30),
        z: kl.z + vz * 0.28
    };
    const midCamIn = {
        x: (startCam.x + sceneCam.x) * 0.5,
        y: (startCam.y + sceneCam.y) * 0.5,
        z: (startCam.z + sceneCam.z) * 0.5
    };
    const midLookIn = {
        x: (startLook.x + sceneLook.x) * 0.5,
        y: (startLook.y + sceneLook.y) * 0.5,
        z: (startLook.z + sceneLook.z) * 0.5
    };
    const midCamOut = {
        x: (sceneCam.x + endCam.x) * 0.5,
        y: (sceneCam.y + endCam.y) * 0.5,
        z: (sceneCam.z + endCam.z) * 0.5
    };
    const midLookOut = {
        x: (sceneLook.x + endLook.x) * 0.5,
        y: (sceneLook.y + endLook.y) * 0.5,
        z: (sceneLook.z + endLook.z) * 0.5
    };

    const tierKey = tier === 0 ? "low" : (tier === 1 ? "mid" : "high");
    const playerAnim = `animation.player.${mode}_${tierKey}`;
    const knockerAnim = tier === 0 ? "animation.knocker.reject_hand" : `animation.knocker.${mode}_${tierKey}`;

    try {
        try { knocker.runCommand(`playanimation @s ${knockerAnim} default 0.08`); } catch {}
        try { player.runCommand(`playanimation @s ${playerAnim} default 0.08`); } catch {}
    } catch {}

    // Smooth, unnoticeable 18-tick (0.9s) quintic glide into scene
    hugCameraCurves.set(player.id, {
        player,
        p0: startCam,
        p1: midCamIn,
        p2: sceneCam,
        l0: startLook,
        l1: midLookIn,
        l2: sceneLook,
        startTick: system.currentTick,
        durationTicks: 18
    });

    let exitTick = 42;
    let endTick = 66;

    if (tier === 0) {
        // Low bond: Knocker stares at hand, turns around & walks away
        exitTick = 42;
        endTick = 66;
        const awayYaw = (kYaw + 180) % 360;
        system.runTimeout(() => {
            const hf = knockerHugFrozen.get(knocker.id);
            if (!hf) return;
            hf.yaw = awayYaw;
            for (let step = 1; step <= 20; step++) {
                system.runTimeout(() => {
                    const cur = knockerHugFrozen.get(knocker.id);
                    if (!cur) return;
                    const u = step / 20;
                    cur.pos = {
                        x: kl.x - vx * (2.4 * u),
                        y: kl.y,
                        z: kl.z - vz * (2.4 * u)
                    };
                }, step);
            }
        }, 29);
    } else if (tier === 1) {
        // Medium bond: crisp awkward fistbump or sharp high-five (+1 bond)
        addBond(player, 1);
        const hitTick = mode === "fistbump" ? 25 : 21;
        system.runTimeout(() => {
            if (mode === "highfive") {
                try { player.playSound("mob.scary_knocker.hand_clap", { volume: 1.0, pitch: 1.08 }); } catch {}
            } else {
                try { player.playSound("step.wood", { volume: 0.9, pitch: 0.78 }); } catch {}
                try { player.playSound("mob.scary_knocker.hand_clap", { volume: 0.35, pitch: 0.65 }); } catch {}
            }
        }, hitTick);
        exitTick = 42;
        endTick = 66;
    } else {
        // High bond: snappy fistbump/high-five + wind-up + centered bro-clasp handshake (+2 bond)
        addBond(player, 2);
        const hitTick = mode === "fistbump" ? 17 : 16;
        const clapTick = mode === "fistbump" ? 29 : 28;
        system.runTimeout(() => {
            if (mode === "highfive") {
                try { player.playSound("mob.scary_knocker.hand_clap", { volume: 1.0, pitch: 1.12 }); } catch {}
            } else {
                try { player.playSound("step.wood", { volume: 0.95, pitch: 0.80 }); } catch {}
                try { player.playSound("mob.scary_knocker.hand_clap", { volume: 0.4, pitch: 0.68 }); } catch {}
            }
            spawnHeartsAround(dim, kl, 5);
        }, hitTick);
        system.runTimeout(() => {
            try { player.playSound("mob.scary_knocker.hand_clap", { volume: 1.0, pitch: 0.88 }); } catch {}
            spawnHeartsAround(dim, kl, 5);
        }, clapTick);
        exitTick = 56;
        endTick = 80;
    }

    // Seamless 22-tick (1.1s) quintic glide back to exact player eye & matching yaw/pitch
    system.runTimeout(() => {
        const entry = hugActivePlayers.get(player.id);
        if (entry) entry.locked = false;
        try { player.runCommand("effect @s invisibility 2 1 true"); } catch {}
        // Pre-position player silently at exact origin + matching rotation while camera glides back
        try {
            player.teleport(pl, { rotation: { x: endPitch, y: endYaw } });
        } catch {
            teleportEntitySafe(player, pl, endYaw);
        }
        hugCameraCurves.set(player.id, {
            player,
            p0: sceneCam,
            p1: midCamOut,
            p2: endCam,
            l0: sceneLook,
            l1: midLookOut,
            l2: endLook,
            startTick: system.currentTick,
            durationTicks: 22
        });
    }, exitTick);

    // Zero-snap handoff back to first-person camera
    system.runTimeout(() => {
        hugCameraCurves.delete(player.id);
        hugActivePlayers.delete(player.id);
        try {
            player.teleport(pl, { rotation: { x: endPitch, y: endYaw } });
        } catch {
            teleportEntitySafe(player, pl, endYaw);
        }
        try { player.runCommand("camera @s clear"); } catch {}
        try { player.runCommand("inputpermission set @s movement enabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera enabled"); } catch {}
        try { player.runCommand("effect @s invisibility 1 1 true"); } catch {}
        knockerHugFrozen.delete(knocker.id);
        if (isEntityValid(knocker)) {
            try { knocker.triggerEvent("hug_end"); } catch {}
            try { knocker.triggerEvent("restore_ai"); } catch {}
            try { knocker.removeTag("popje"); } catch {}
            try { knocker.removeTag("focus"); } catch {}
            if (tier === 0) {
                try { knocker.addTag("flee"); } catch {}
                system.runTimeout(() => {
                    if (isEntityValid(knocker)) { try { knocker.removeTag("flee"); } catch {} }
                }, 40);
            }
        }
    }, endTick);
}

function startDanceAnimation(player, knocker, tier) {
    if (knockerHugFrozen.has(knocker.id) || knockerDancing.has(knocker.id)) return;
    const dim = player.dimension;
    if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }

    const kl = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const pl = { x: player.location.x, y: player.location.y, z: player.location.z };
    let vx = pl.x - kl.x;
    let vz = pl.z - kl.z;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 0.05) { vx = 0; vz = 1; } else { vx /= vLen; vz /= vLen; }
    const kYaw = (Math.atan2(-vx, vz) * 180) / Math.PI;

    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent(tier === 0 ? "wait_start" : "dance_start"); } catch {}

    if (tier === 0) {
        // Low bond: fast, sharp player-like 3 crouches, then says "I already danced."
        knockerHugFrozen.set(knocker.id, { entity: knocker, pos: kl, yaw: kYaw });
        teleportEntitySafe(knocker, kl, kYaw);
        try { knocker.runCommand("playanimation @s animation.knocker.dance_low default 0.05"); } catch {}
        system.runTimeout(() => {
            say(player, "I already danced.", 0, 0);
        }, 15);
        system.runTimeout(() => {
            knockerHugFrozen.delete(knocker.id);
            if (isEntityValid(knocker)) {
                try { knocker.triggerEvent("wait_end"); } catch {}
            }
        }, 20);
    } else {
        // Normal & High bond: Player KEEPS full control! Knocker hops back & forth in 2-block radius spinning 360 in T-pose for 8s with dance music!
        addBond(player, 1);
        try { dim.playSound("mob.scary_knocker.dance_music", knocker.location, { volume: 1.2, pitch: 1.0 }); } catch { try { knocker.runCommand("playsound mob.scary_knocker.dance_music @a ~ ~ ~ 1.2 1.0"); } catch {} }
        const now = system.currentTick;
        knockerDancing.set(knocker.id, {
            entity: knocker,
            player,
            origin: kl,
            startTick: now,
            endTick: now + 160, // 8 seconds
            curX: kl.x,
            curZ: kl.z,
            targetX: kl.x + 1.5,
            targetZ: kl.z,
            nextPickTick: now,
            yaw: kYaw
        });
        try { knocker.runCommand("playanimation @s animation.knocker.dance_full default 0.05"); } catch {}
        for (let nt = 10; nt < 155; nt += 20) {
            system.runTimeout(() => {
                if (!isEntityValid(knocker) || !knockerDancing.has(knocker.id)) return;
                const p = knocker.location;
                try { dim.spawnParticle("minecraft:note_particle", { x: p.x + (Math.random() - 0.5) * 0.9, y: p.y + 2.1, z: p.z + (Math.random() - 0.5) * 0.9 }); } catch {}
            }, nt);
        }
    }
}


// Force the HUD title string away from k_* vignette triggers ("title clear" alone can leave the
// overlay bound to the old string, which kept the black/red screen stuck).
function resetVignetteTitle(player) {
    try { player.runCommand("title @s times 0 2 0"); } catch {}
    try { player.runCommand("title @s title k_off"); } catch {}
    system.runTimeout(() => {
        try { player.runCommand("title @s clear"); } catch {}
        try { player.runCommand("title @s reset"); } catch {}
    }, 4);
}

function startPetRejectCutscene(player, knocker) {
    if (hugActivePlayers.has(player.id)) return;

    const dim = player.dimension;
    if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }

    const kl = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const pl = { x: player.location.x, y: player.location.y, z: player.location.z };

    let vx = pl.x - kl.x;
    let vz = pl.z - kl.z;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 0.05) { vx = 0; vz = 1; } else { vx /= vLen; vz /= vLen; }

    const kYaw = (Math.atan2(-vx, vz) * 180) / Math.PI;
    const pYaw = (Math.atan2(vx, -vz) * 180) / Math.PI;
    const rightX = vz;
    const rightZ = -vx;

    let startCam = { x: pl.x, y: pl.y + 1.62, z: pl.z };
    let startLook = { x: kl.x, y: kl.y + 1.45, z: kl.z };
    try {
        const hl = player.getHeadLocation();
        const vd = player.getViewDirection();
        startCam = { x: hl.x, y: hl.y, z: hl.z };
        startLook = { x: hl.x + vd.x * 2.0, y: hl.y + vd.y * 2.0, z: hl.z + vd.z * 2.0 };
    } catch {}

    knockerHugFrozen.set(knocker.id, { entity: knocker, pos: { ...kl }, yaw: kYaw });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("exec_start"); } catch {}
    try { knocker.runCommand("replaceitem entity @s slot.weapon.mainhand 0 air"); } catch {}
    try { knocker.runCommand(`tp @s ${kl.x.toFixed(2)} ${kl.y.toFixed(2)} ${kl.z.toFixed(2)} ${kYaw.toFixed(1)} 0`); } catch {}
    teleportEntitySafe(knocker, kl, kYaw);

    const pStartPos = { x: kl.x + vx * 1.10, y: kl.y, z: kl.z + vz * 1.10 };
    const pFallPos  = { x: kl.x + vx * 2.15, y: kl.y, z: kl.z + vz * 2.15 };
    const kKneelPos = { x: kl.x + vx * 1.38, y: kl.y, z: kl.z + vz * 1.38 };

    hugActivePlayers.set(player.id, { player, pos: { ...pStartPos }, yaw: pYaw, pitch: 0, locked: true });
    try {
        try { player.runCommand("inputpermission set @s movement disabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera disabled"); } catch {}
        player.runCommand(
            `camera @s set minecraft:free pos ${startCam.x.toFixed(3)} ${startCam.y.toFixed(3)} ${startCam.z.toFixed(3)} facing ${startLook.x.toFixed(3)} ${startLook.y.toFixed(3)} ${startLook.z.toFixed(3)}`
        );
        try { knocker.runCommand("playanimation @s animation.knocker.pet_execute default 0.08"); } catch {}
        try { player.runCommand("playanimation @s animation.player.pet_execute_victim default 0.08"); } catch {}
    } catch {}

    // Beat 1 (Tick 5 = 0.25s): HARD SHOVE! Knocker says "No te metas conmigo." and player drops sharply onto their back
    const fallCam = { x: pFallPos.x + vx * 0.44, y: kl.y + 0.48, z: pFallPos.z + vz * 0.44 };
    const fallMid = { x: (startCam.x + fallCam.x) / 2 + rightX * 0.08, y: kl.y + 1.05, z: (startCam.z + fallCam.z) / 2 + rightZ * 0.08 };
    const knockerChestLook = { x: kl.x, y: kl.y + 1.38, z: kl.z };

    system.runTimeout(() => {
        say(player, "No te metas conmigo.", 0, 0);
        try { player.playSound("game.player.hurt", { volume: 1.0, pitch: 0.85 }); } catch {}
        try { player.playSound("mob.irongolem.throw", { volume: 0.9, pitch: 0.8 }); } catch {}
        try { player.runCommand("camera @s fov_set 82 0.25 out_cubic"); } catch {}

        for (let step = 1; step <= 6; step++) {
            system.runTimeout(() => {
                const hp = hugActivePlayers.get(player.id);
                if (!hp) return;
                const u = step / 6;
                const easeOut = 1 - Math.pow(1 - u, 3);
                hp.pos = {
                    x: pStartPos.x + (pFallPos.x - pStartPos.x) * easeOut,
                    y: pStartPos.y,
                    z: pStartPos.z + (pFallPos.z - pStartPos.z) * easeOut
                };
            }, step);
        }

        hugCameraCurves.set(player.id, {
            player,
            p0: startCam,
            p1: fallMid,
            p2: fallCam,
            l0: startLook,
            l1: knockerChestLook,
            l2: knockerChestLook,
            startTick: system.currentTick,
            durationTicks: 5
        });
    }, 5);

    system.runTimeout(() => {
        try { player.playSound("fall.big", { volume: 1.0, pitch: 0.78 }); } catch {}
        try {
            player.runCommand(
                `camera @s set minecraft:free ease 0.08 out_quad pos ${fallCam.x.toFixed(3)} ${(fallCam.y + 0.07).toFixed(3)} ${fallCam.z.toFixed(3)} facing ${knockerChestLook.x.toFixed(3)} ${knockerChestLook.y.toFixed(3)} ${knockerChestLook.z.toFixed(3)}`
            );
        } catch {}
    }, 12);
    system.runTimeout(() => {
        try {
            player.runCommand(
                `camera @s set minecraft:free ease 0.10 in_out_quad pos ${fallCam.x.toFixed(3)} ${fallCam.y.toFixed(3)} ${fallCam.z.toFixed(3)} facing ${knockerChestLook.x.toFixed(3)} ${knockerChestLook.y.toFixed(3)} ${knockerChestLook.z.toFixed(3)}`
            );
        } catch {}
    }, 14);

    // Beat 2 (Tick 18 = 0.90s): Knocker walks slowly & menacingly right up to the fallen player (NO axe!)
    const chokeCamBase = { x: pFallPos.x + vx * 0.36, y: kl.y + 0.42, z: pFallPos.z + vz * 0.36 };
    const kneelFaceLook = { x: kKneelPos.x, y: kl.y + 1.16, z: kKneelPos.z };

    system.runTimeout(() => {
        try { player.runCommand("camera @s fov_set 74 1.05 in_out_sine"); } catch {}

        for (let step = 1; step <= 21; step++) {
            system.runTimeout(() => {
                const hf = knockerHugFrozen.get(knocker.id);
                if (!hf) return;
                const u = step / 21;
                const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
                hf.pos = {
                    x: kl.x + (kKneelPos.x - kl.x) * s,
                    y: kl.y,
                    z: kl.z + (kKneelPos.z - kl.z) * s
                };
            }, step);
        }

        const standFaceLook = { x: kKneelPos.x, y: kl.y + 1.56, z: kKneelPos.z };
        hugCameraCurves.set(player.id, {
            player,
            p0: fallCam,
            p1: { x: (fallCam.x + chokeCamBase.x) / 2, y: kl.y + 0.44, z: (fallCam.z + chokeCamBase.z) / 2 },
            p2: chokeCamBase,
            l0: knockerChestLook,
            l1: { x: (knockerChestLook.x + standFaceLook.x) / 2, y: kl.y + 1.48, z: (knockerChestLook.z + standFaceLook.z) / 2 },
            l2: standFaceLook,
            startTick: system.currentTick,
            durationTicks: 21
        });
    }, 18);

    system.runTimeout(() => { try { player.playSound("step.stone", { volume: 0.85, pitch: 0.7 }); } catch {} }, 24);
    system.runTimeout(() => { try { player.playSound("step.stone", { volume: 0.90, pitch: 0.65 }); } catch {} }, 33);

    // Beat 3 (Tick 40 = 2.00s): Knocker kneels down & reaches down past bottom of screen to strangle player
    system.runTimeout(() => {
        const standFaceLook = { x: kKneelPos.x, y: kl.y + 1.56, z: kKneelPos.z };
        hugCameraCurves.set(player.id, {
            player,
            p0: chokeCamBase,
            p1: chokeCamBase,
            p2: chokeCamBase,
            l0: standFaceLook,
            l1: { x: kKneelPos.x, y: kl.y + 1.32, z: kKneelPos.z },
            l2: kneelFaceLook,
            startTick: system.currentTick,
            durationTicks: 10
        });
    }, 40);

    system.runTimeout(() => {
        try { player.playSound("step.cloth", { volume: 0.95, pitch: 0.72 }); } catch {}
        try { player.playSound("step.stone", { volume: 0.55, pitch: 0.60 }); } catch {}
    }, 45);

    // Beat 4 (Ticks 51..231 = 9.0 FULL SECONDS of strangulation!)
    system.runTimeout(() => {
        try { player.playSound("game.player.hurt", { volume: 0.8, pitch: 0.68 }); } catch {}
        try { player.playSound("mob.scary_knocker.choke_drone", { volume: 1.0, pitch: 1.0 }); } catch {}
        try { player.runCommand("camera @s fov_set 64 2.4 in_out_sine"); } catch {}
        // Single title: the growing black vignette is animated in the HUD (alpha layers), no per-stage title swaps
        try {
            player.runCommand("title @s times 0 240 0");
            player.runCommand("title @s title k_choke_vig");
        } catch {}
    }, 51);

    system.runTimeout(() => { try { player.runCommand("camera @s fov_set 52 2.4 in_out_sine"); } catch {} }, 100);
    system.runTimeout(() => { try { player.runCommand("camera @s fov_set 40 2.4 in_out_sine"); } catch {} }, 150);
    system.runTimeout(() => { try { player.runCommand("camera @s fov_set 30 2.0 in_out_sine"); } catch {} }, 186);

    // Progressive camera shake + claustrophobic push onto Knocker's face over 9.0s
    const chokeStartTick = 51;
    const chokeDurationTicks = 178;
    for (let step = 0; step < chokeDurationTicks; step += 2) {
        system.runTimeout(() => {
            if (!isEntityValid(player) || !hugActivePlayers.has(player.id)) return;
            const u = step / chokeDurationTicks;
            const ampPos = 0.002 + 0.036 * (u * u);
            const ampLook = 0.004 + 0.075 * (u * u);
            const ph = step * 1.73;
            const jx = (Math.sin(ph * 2.1) + Math.cos(ph * 3.7)) * 0.5 * ampPos;
            const jy = (Math.cos(ph * 2.9) - Math.sin(ph * 4.3)) * 0.5 * ampPos;
            const lx = (Math.sin(ph * 2.5 + 1.0) + Math.cos(ph * 4.1)) * 0.5 * ampLook;
            const ly = (Math.cos(ph * 3.1 + 0.5) - Math.sin(ph * 4.7)) * 0.5 * ampLook;
            const push = u * 0.10;
            const cx = chokeCamBase.x - vx * push + rightX * jx;
            const cy = chokeCamBase.y + jy;
            const cz = chokeCamBase.z - vz * push + rightZ * jx;
            const tx = kneelFaceLook.x + rightX * lx;
            const ty = kneelFaceLook.y + ly;
            const tz = kneelFaceLook.z + rightZ * lx;
            try {
                player.runCommand(
                    `camera @s set minecraft:free ease 0.09 linear pos ${cx.toFixed(3)} ${cy.toFixed(3)} ${cz.toFixed(3)} facing ${tx.toFixed(3)} ${ty.toFixed(3)} ${tz.toFixed(3)}`
                );
            } catch {}
        }, chokeStartTick + step);
    }

    // Beat 5a (Tick 227 = 11.35s): Entire screen goes 100% solid pitch-black!
    system.runTimeout(() => {
        try { player.runCommand("camera @s fade time 0.20 1.8 0.45 color 0 0 0"); } catch {}
        try { player.runCommand("stopsound @s mob.scary_knocker.choke_drone"); } catch {}
        hugCameraCurves.delete(player.id);
        hugActivePlayers.delete(player.id);
    }, 227);

    // Beat 5b (Tick 232 = 11.60s): Guaranteed death with STANDARD VANILLA death sound!
    system.runTimeout(() => {
        let wasCreative = false;
        try {
            const gm = String(player.getGameMode?.() ?? "").toLowerCase();
            if (gm === "creative") wasCreative = true;
        } catch {}
        if (wasCreative) {
            try { player.addTag("k_restore_creative"); } catch {}
            try { player.runCommand("gamemode survival @s"); } catch {}
        }
        resetVignetteTitle(player);
        try { player.kill(); } catch {}
        try { player.runCommand("kill @s"); } catch {}
    }, 232);

    // Cleanup camera, FOV, input permissions & Knocker AI (Tick 242 = 12.10s)
    system.runTimeout(() => {
        hugCameraCurves.delete(player.id);
        hugActivePlayers.delete(player.id);
        try { player.runCommand("camera @s fov_clear 0.1 linear"); } catch {}
        try { player.runCommand("camera @s clear"); } catch {}
        resetVignetteTitle(player);
        try { player.runCommand("inputpermission set @s movement enabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera enabled"); } catch {}
        knockerHugFrozen.delete(knocker.id);
        if (isEntityValid(knocker)) {
            try { knocker.triggerEvent("hug_end"); } catch {}
            try { knocker.triggerEvent("restore_ai"); } catch {}
            try { knocker.removeTag("popje"); } catch {}
            try { knocker.removeTag("focus"); } catch {}
        }
    }, 242);
}

function startPetAnimation(player, knocker, tier) {
    if (hugActivePlayers.has(player.id)) return;

    const dim = player.dimension;
    if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }

    const kl = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const pl = { x: player.location.x, y: player.location.y, z: player.location.z };

    let vx = pl.x - kl.x;
    let vz = pl.z - kl.z;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 0.05) { vx = 0; vz = 1; } else { vx /= vLen; vz /= vLen; }

    const kYaw = (Math.atan2(-vx, vz) * 180) / Math.PI;
    const pYaw = (Math.atan2(vx, -vz) * 180) / Math.PI;
    const rightX = vz;
    const rightZ = -vx;

    // Lock Knocker crouched facing the player (exact same lock as hug)
    knockerHugFrozen.set(knocker.id, { entity: knocker, pos: kl, yaw: kYaw });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("hug_start"); } catch {}
    try { knocker.runCommand(`tp @s ${kl.x.toFixed(2)} ${kl.y.toFixed(2)} ${kl.z.toFixed(2)} ${kYaw.toFixed(1)} 0`); } catch {}
    teleportEntitySafe(knocker, kl, kYaw);
    try { knocker.setRotation({ x: 0, y: kYaw }); } catch {}

    // Lock player ~0.85 blocks in front of Knocker (body hidden by animation, only rightArm visible!)
    const petPlayerPos = { x: kl.x + vx * 0.85, y: kl.y, z: kl.z + vz * 0.85 };
    hugActivePlayers.set(player.id, { player, pos: petPlayerPos, yaw: pYaw, pitch: 0, locked: true });
    teleportEntitySafe(player, petPlayerPos, pYaw, 0);

    // Smooth camera from player's exact standing spot in to a warm close-up of Knocker's head
    const startCam = { x: pl.x, y: pl.y + 1.62, z: pl.z };
    const faceLook = { x: kl.x, y: kl.y + 1.32, z: kl.z };
    const petCam = {
        x: kl.x + vx * 1.18 - rightX * 0.14,
        y: kl.y + 1.48,
        z: kl.z + vz * 1.18 - rightZ * 0.14
    };
    const petLook = {
        x: kl.x + rightX * 0.04,
        y: kl.y + 1.24,
        z: kl.z + rightZ * 0.04
    };

    try {
        try { player.runCommand("inputpermission set @s movement disabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera disabled"); } catch {}
        player.runCommand("title @s times 10 52 16");
        player.runCommand("title @s title k_bed_vig");
        player.runCommand(
            `camera @s set minecraft:free pos ${startCam.x.toFixed(2)} ${startCam.y.toFixed(2)} ${startCam.z.toFixed(2)} facing ${faceLook.x.toFixed(2)} ${faceLook.y.toFixed(2)} ${faceLook.z.toFixed(2)}`
        );
        try { player.runCommand("camera @s fov_set 68 0.65 in_out_sine"); } catch {}
        try { knocker.runCommand("playanimation @s animation.knocker.pet_react default 0.15"); } catch {}
        try { player.runCommand("playanimation @s animation.player.pet_knocker default 0.15"); } catch {}
    } catch {}

    // Smooth glide in (0.65s in_out_sine)
    system.runTimeout(() => {
        try {
            player.runCommand(
                `camera @s set minecraft:free ease 0.65 in_out_sine pos ${petCam.x.toFixed(2)} ${petCam.y.toFixed(2)} ${petCam.z.toFixed(2)} facing ${petLook.x.toFixed(2)} ${petLook.y.toFixed(2)} ${petLook.z.toFixed(2)}`
            );
        } catch {}
    }, 2);

    // Soft cloth petting sounds synced with the 3 strokes (0.85s=17t, 1.52s=30t, 2.18s=44t)
    for (const st of [17, 30, 44]) {
        system.runTimeout(() => {
            try { player.playSound("step.cloth", { volume: 0.45, pitch: 0.88 }); } catch {}
        }, st);
    }

    // Heart particles on normal & high bond
    spawnHeartsAround(dim, kl, tier >= 2 ? 6 : 3);
    if (tier >= 2) {
        system.runTimeout(() => { spawnHeartsAround(dim, kl, 4); }, 28);
    }

    // Smooth exit back to player's original spot (0.90s in_out_sine)
    system.runTimeout(() => {
        const entry = hugActivePlayers.get(player.id);
        if (entry) entry.locked = false;
        try { player.runCommand("effect @s invisibility 3 1 true"); } catch {}
        try { player.runCommand("camera @s fov_clear 0.90 in_out_sine"); } catch {}
        try {
            player.runCommand(
                `camera @s set minecraft:free ease 0.90 in_out_sine pos ${startCam.x.toFixed(2)} ${startCam.y.toFixed(2)} ${startCam.z.toFixed(2)} facing ${faceLook.x.toFixed(2)} ${faceLook.y.toFixed(2)} ${faceLook.z.toFixed(2)}`
            );
        } catch {}
    }, 54);

    // Clean finish after pull-back completes (tick 74)
    system.runTimeout(() => {
        hugActivePlayers.delete(player.id);
        teleportEntitySafe(player, pl, pYaw);
        try { player.runCommand("camera @s clear"); } catch {}
        try { player.runCommand("title @s clear"); } catch {}
        try { player.runCommand("inputpermission set @s movement enabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera enabled"); } catch {}
        try { player.runCommand("effect @s invisibility 1 1 true"); } catch {}
        knockerHugFrozen.delete(knocker.id);
        if (isEntityValid(knocker)) {
            try { knocker.triggerEvent("hug_end"); } catch {}
            // Stay attentive for 6s (120 ticks), then automatically resume original roaming AI
            startKnockerWait(player, knocker, 120);
        }
    }, 74);
}

function startHugCutscene(player, knocker, tier) {
    if (hugActivePlayers.has(player.id)) return;
    hugActivePlayers.set(player.id, { player, pos: player.location, yaw: 0, locked: false });

    const dim = player.dimension;
    // Cancel any wait / bed state first
    if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
    if (knockerLyingBeds.has(knocker.id) || knockerRunTargets.has(knocker.id)) {
        standUpKnocker(knocker);
    }

    const kl = { x: knocker.location.x, y: knocker.location.y, z: knocker.location.z };
    const pl = { x: player.location.x, y: player.location.y, z: player.location.z };

    // Unit vector from Knocker toward Player (horizontal)
    let vx = pl.x - kl.x;
    let vz = pl.z - kl.z;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 0.05) { vx = 0; vz = 1; } else { vx /= vLen; vz /= vLen; }

    // Knocker yaw facing directly toward the player; player yaw facing directly toward Knocker
    const kYaw = (Math.atan2(-vx, vz) * 180) / Math.PI;
    const pYaw = (Math.atan2(vx, -vz) * 180) / Math.PI;
    // Viewer's right vector (looking from player toward Knocker): (vz, -vx)
    const rightX = vz;
    const rightZ = -vx;

    // Instantly snap Knocker to face the player and freeze him completely in place
    knockerHugFrozen.set(knocker.id, { entity: knocker, pos: kl, yaw: kYaw });
    try { knocker.removeTag("flee"); } catch {}
    try { knocker.addTag("focus"); } catch {}
    try { knocker.addTag("popje"); } catch {}
    try { knocker.triggerEvent("hug_start"); } catch {}
    try { knocker.runCommand(`tp @s ${kl.x.toFixed(2)} ${kl.y.toFixed(2)} ${kl.z.toFixed(2)} ${kYaw.toFixed(1)} 0`); } catch {}
    teleportEntitySafe(knocker, kl, kYaw);
    try { knocker.setRotation({ x: 0, y: kYaw }); } catch {}

    // Capture player's EXACT live eye position & live look target BEFORE moving the player (zero jump!)
    let startCam = { x: pl.x, y: pl.y + 1.62, z: pl.z };
    let startLook = { x: kl.x, y: kl.y + 1.32, z: kl.z };
    try {
        const hl = player.getHeadLocation();
        const vd = player.getViewDirection();
        startCam = { x: hl.x, y: hl.y, z: hl.z };
        startLook = { x: hl.x + vd.x * 2.0, y: hl.y + vd.y * 2.0, z: hl.z + vd.z * 2.0 };
    } catch {}
    const faceLook = {
        x: kl.x,
        y: kl.y + 1.32,
        z: kl.z
    };

    // Anchor free camera at the exact live player eye BEFORE teleporting player body!
    try {
        try { player.runCommand("inputpermission set @s movement disabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera disabled"); } catch {}
        player.runCommand(
            `camera @s set minecraft:free pos ${startCam.x.toFixed(3)} ${startCam.y.toFixed(3)} ${startCam.z.toFixed(3)} facing ${startLook.x.toFixed(3)} ${startLook.y.toFixed(3)} ${startLook.z.toFixed(3)}`
        );
    } catch {}

    // Now lock player relative to Knocker's exact back position & rotation (camera stays untouched at startCam!)
    const hugPlayerPos = { x: kl.x + vx * 0.42, y: kl.y, z: kl.z + vz * 0.42 };
    hugActivePlayers.set(player.id, { player, pos: hugPlayerPos, yaw: pYaw, locked: true });
    teleportEntitySafe(player, hugPlayerPos, pYaw);

    // Bézier control point clearly outside Knocker's right shoulder so the curve smoothly arcs around the shoulder (NEVER through his head!)
    const shoulderCtrl = {
        x: kl.x + vx * 0.48 + rightX * 0.88,
        y: kl.y + 1.56,
        z: kl.z + vz * 0.48 + rightZ * 0.88
    };
    const shoulderLookCtrl = {
        x: kl.x - vx * 0.25 + rightX * 0.22,
        y: kl.y + 0.90,
        z: kl.z - vz * 0.25 + rightZ * 0.22
    };

    // Final hug camera over shoulder looking down onto Knocker's back
    const hugCam = {
        x: kl.x - vx * 0.14 + rightX * 0.22,
        y: kl.y + 1.50,
        z: kl.z - vz * 0.14 + rightZ * 0.22
    };
    const hugLook = {
        x: kl.x - vx * 0.56 + rightX * 0.08,
        y: kl.y + 0.28,
        z: kl.z - vz * 0.56 + rightZ * 0.08
    };

    try {
        player.runCommand("title @s times 8 54 16");
        player.runCommand("title @s title k_bed_vig");
        try { player.runCommand("camera @s fov_set 68 0.70 in_out_sine"); } catch {}
        // Hide Knocker's head for exactly 2.45s (49 ticks) — reappears right as player lifts head!
        try { knocker.runCommand("playanimation @s animation.knocker.hug_hide_head default 0.1"); } catch {}
        // Play silky-smooth organic upper-back patting animation on the player's arm
        try { player.runCommand("playanimation @s animation.player.hug_pat default 0.15"); } catch {}
    } catch {}

    // Continuous quadratic Bézier entry curve (14 ticks = 0.70s) from exact live eye around shoulder -> hugCam
    hugCameraCurves.set(player.id, {
        player,
        p0: startCam,
        p1: shoulderCtrl,
        p2: hugCam,
        l0: startLook,
        l1: shoulderLookCtrl,
        l2: hugLook,
        startTick: system.currentTick,
        durationTicks: 14
    });

    // Soft cloth pat sound on each of the 3 weighty pats (0.78s=16t, 1.34s=27t, 1.90s=38t)
    const patTicks = [16, 27, 38];
    for (const pt of patTicks) {
        system.runTimeout(() => {
            try { player.playSound("step.cloth", { volume: 0.60, pitch: 0.72 }); } catch {}
        }, pt);
    }

    // Hearts during hug on high bond
    if (tier >= 2) {
        spawnHeartsAround(dim, kl, 6);
        system.runTimeout(() => { spawnHeartsAround(dim, kl, 5); }, 20);
        system.runTimeout(() => { spawnHeartsAround(dim, kl, 5); }, 38);
    }

    // Single continuous quadratic Bézier exit curve (21 ticks = 1.05s) curving smoothly around shoulder back to startCam!
    system.runTimeout(() => {
        const entry = hugActivePlayers.get(player.id);
        if (entry) entry.locked = false;
        try { player.runCommand("effect @s invisibility 3 1 true"); } catch {}
        try { player.runCommand("camera @s fov_clear 1.05 in_out_sine"); } catch {}
        hugCameraCurves.set(player.id, {
            player,
            p0: hugCam,
            p1: shoulderCtrl,
            p2: startCam,
            l0: hugLook,
            l1: shoulderLookCtrl,
            l2: faceLook,
            startTick: system.currentTick,
            durationTicks: 21
        });
    }, 49);

    // End hug cutscene smoothly after full Bézier exit curve & FOV transition finish (tick 72)
    system.runTimeout(() => {
        hugCameraCurves.delete(player.id);
        hugActivePlayers.delete(player.id);
        teleportEntitySafe(player, pl, pYaw);
        try { player.runCommand("camera @s clear"); } catch {}
        try { player.runCommand("title @s clear"); } catch {}
        try { player.runCommand("inputpermission set @s movement enabled"); } catch {}
        try { player.runCommand("inputpermission set @s camera enabled"); } catch {}
        try { player.runCommand("effect @s invisibility 1 1 true"); } catch {}
        knockerHugFrozen.delete(knocker.id);
        if (isEntityValid(knocker)) {
            try { knocker.triggerEvent("hug_end"); } catch {}
            // Stay attentive for 6s (120 ticks), then automatically resume original roaming AI
            startKnockerWait(player, knocker, 120);
        }
    }, 72);
}

function showActions(player) {
    system.run(() => {
        const dim0 = player.dimension;
        const nearK0 = findNearestKnocker(dim0, player.location);
        const alreadyWaiting = !!(nearK0 && isEntityValid(nearK0) && knockerWaiting.has(nearK0.id));

        const form = new ActionFormData();
        form.title("§8Actions §7(v1.2.67)");
        form.body("§7Choose an action for the Knocker:");
        form.button("Lie on the bed");
        form.button("Pet");
        form.button("Hug");
        form.button(alreadyWaiting ? "Come here" : "Wait");
        form.button("Dance");
        form.button("High five / Fist bump");
        form.button("§f◄");

        form.show(player).then(response => {
            if (response.canceled) return;
            if (response.selection === 6) {
                openMenu(player, 1);
                return;
            }
            if (response.selection === 5) {
                // Дай пять / Кулачок (within 3.5 blocks)
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        const dim = player.dimension;
                        const knocker = findNearestKnocker(dim, player.location);
                        if (!knocker || !isEntityValid(knocker) || knocker.dimension.id !== dim.id) {
                            sayTooFar(player, tier);
                            return;
                        }
                        const dx0 = player.location.x - knocker.location.x;
                        const dy0 = player.location.y - knocker.location.y;
                        const dz0 = player.location.z - knocker.location.z;
                        if (Math.hypot(dx0, dy0, dz0) > 3.5) {
                            sayTooFar(player, tier);
                            return;
                        }
                        startHandInteraction(player, knocker, tier);
                    } catch {}
                });
                return;
            }
            if (response.selection === 4) {
                // Потанцевать
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        const dim = player.dimension;
                        const knocker = findNearestKnocker(dim, player.location);
                        if (!knocker || !isEntityValid(knocker) || knocker.dimension.id !== dim.id) {
                            say(player, "I am too far away.", tier, 0);
                            return;
                        }
                        startDanceAnimation(player, knocker, tier);
                    } catch {}
                });
                return;
            }
            if (response.selection === 3) {
                // Постой / Иди toggle
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        const dim = player.dimension;
                        const knocker = findNearestKnocker(dim, player.location);
                        if (knocker && isEntityValid(knocker) && knockerWaiting.has(knocker.id)) {
                            endKnockerWait(knocker);
                            say(player, pick(["Voy.", "Good.", "It’s okay."]), tier, 0);
                        } else {
                            respond(player, R.waitKnocker, tier, 0);
                            if (knocker && isEntityValid(knocker)) {
                                startKnockerWait(player, knocker);
                            }
                        }
                    } catch {}
                });
                return;
            }
            if (response.selection === 2) {
                // Обнять (only within 3 blocks!)
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        const dim = player.dimension;
                        const knocker = findNearestKnocker(dim, player.location);
                        if (!knocker || !isEntityValid(knocker) || knocker.dimension.id !== dim.id) {
                            say(player, "I am too far away.", tier, 0);
                            return;
                        }
                        const dx0 = player.location.x - knocker.location.x;
                        const dy0 = player.location.y - knocker.location.y;
                        const dz0 = player.location.z - knocker.location.z;
                        const dist = Math.hypot(dx0, dy0, dz0);
                        if (dist > 3.0) {
                            sayTooFar(player, tier);
                            return;
                        }

                        const gainAmt = tier >= 2 ? 2 : (tier === 1 ? 1 : 0);
                        respond(player, R.hugKnocker, tier, gainAmt);

                        if (tier === 0) {
                            if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
                            const kl = knocker.location;
                            const pl = player.location;
                            let dx = pl.x - kl.x;
                            let dz = pl.z - kl.z;
                            const hDist = Math.hypot(dx, dz) || 1;
                            dx /= hDist;
                            dz /= hDist;
                            const kYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
                            try { knocker.setRotation({ x: 0, y: kYaw }); } catch {}
                            try { knocker.runCommand("playanimation @s animation.humanoid.attack.rotations a 0.5"); } catch {}
                            try { player.applyDamage(3); } catch {}
                            try { player.applyKnockback(dx, dz, 1.3, 0.35); } catch {
                                try { player.applyImpulse({ x: dx * 0.6, y: 0.3, z: dz * 0.6 }); } catch {}
                            }
                            try { player.playSound("game.player.hurt", { volume: 1.0, pitch: 1.0 }); } catch {}
                        } else {
                            startHugCutscene(player, knocker, tier);
                        }
                    } catch {}
                });
                return;
            }
            if (response.selection === 1) {
                // Погладить (within 3.5 blocks)
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        const dim = player.dimension;
                        const knocker = findNearestKnocker(dim, player.location);
                        if (!knocker || !isEntityValid(knocker) || knocker.dimension.id !== dim.id) {
                            say(player, "I am too far away.", tier, 0);
                            return;
                        }
                        const dx0 = player.location.x - knocker.location.x;
                        const dy0 = player.location.y - knocker.location.y;
                        const dz0 = player.location.z - knocker.location.z;
                        if (Math.hypot(dx0, dy0, dz0) > 3.5) {
                            sayTooFar(player, tier);
                            return;
                        }

                        const gainAmt = tier >= 2 ? 2 : (tier === 1 ? 1 : 0);
                        if (tier === 0) {
                            const bonus = petExecBonus.get(player.id) ?? 0;
                            const execChance = Math.min(1.0, (25 + bonus) / 100);
                            if (Math.random() < execChance) {
                                petExecBonus.set(player.id, 0);
                                startPetRejectCutscene(player, knocker);
                            } else {
                                petExecBonus.set(player.id, Math.min(75, bonus + 10));
                                if (knockerWaiting.has(knocker.id)) endKnockerWait(knocker);
                                respond(player, R.petKnocker, tier, gainAmt);
                                const kl = knocker.location;
                                const pl = player.location;
                                let dx = pl.x - kl.x;
                                let dz = pl.z - kl.z;
                                const hDist = Math.hypot(dx, dz) || 1;
                                dx /= hDist;
                                dz /= hDist;
                                const kYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
                                try { knocker.setRotation({ x: 0, y: kYaw }); } catch {}
                                // Show angry face & stand in place — smack once for 1 heart (2 HP), no relentless chasing!
                                try { knocker.triggerEvent("angry_face_on"); } catch {}
                                try { knocker.runCommand("playanimation @s animation.humanoid.attack.rotations a 0.5"); } catch {}
                                system.runTimeout(() => {
                                    if (!isEntityValid(player)) return;
                                    try {
                                        player.applyDamage(2, { cause: "entityAttack", damagingEntity: isEntityValid(knocker) ? knocker : undefined });
                                    } catch {
                                        try { player.runCommand("damage @s 2 entity_attack"); } catch {}
                                    }
                                    try { player.applyKnockback(dx, dz, 0.85, 0.28); } catch { try { player.applyImpulse({ x: dx * 0.45, y: 0.22, z: dz * 0.45 }); } catch {} }
                                    try { player.playSound("game.player.hurt", { volume: 0.9, pitch: 1.0 }); } catch {}
                                }, 4);
                                system.runTimeout(() => {
                                    if (isEntityValid(knocker) && !knockerHugFrozen.has(knocker.id) && !knockerDancing.has(knocker.id)) {
                                        try { knocker.triggerEvent("angry_face_off"); } catch {}
                                    }
                                }, 60);
                            }
                        } else {
                            respond(player, R.petKnocker, tier, gainAmt);
                            startPetAnimation(player, knocker, tier);
                        }
                    } catch {}
                });
                return;
            }
            if (response.selection === 0) {
                system.run(() => {
                    try {
                        const bond = getBond(player);
                        const tier = getTier(bond);
                        respond(player, R.lieOnBed, tier, tier >= 2 ? 1 : 0);

                        if (tier >= 2) {
                            const dim = player.dimension;
                            const bed = findNearestBed(dim, player.location, 16);
                            if (!bed) {
                                say(player, "No veo ninguna cama cerca.", tier, 10);
                                return;
                            }

                            let knocker = findNearestKnocker(dim, player.location);
                            if (!knocker) {
                                summoningKnocker = true;
                                try {
                                    knocker = dim.spawnEntity("knocker:obsesion_for_you", {
                                        x: Math.round(player.location.x) + 3,
                                        y: Math.round(player.location.y),
                                        z: Math.round(player.location.z) + 3
                                    });
                                    knocker.addTag("bypass");
                                } catch {}
                                system.runTimeout(() => { summoningKnocker = false; }, 2);
                            } else if (knocker.dimension.id !== dim.id) {
                                try {
                                    knocker.teleport(
                                        { x: player.location.x + 3, y: player.location.y, z: player.location.z + 3 },
                                        { dimension: dim }
                                    );
                                } catch {}
                            }
                            if (knocker) {
                                sendKnockerToBed(knocker, dim, bed);
                            }
                        }
                    } catch (err) {
                        try { player.sendMessage(`§c[Knocker Bed Error]: ${err}`); } catch {}
                    }
                });
            }
        });
    });
}

// 1-tick loop: keep lying & hugging Knocker strictly locked (no turning!), watch waypoint, sync nighttime sleep
system.runInterval(() => {
    // 0d. Drive Knocker's 10-second hopping T-pose 360 dance within 2-block radius
    for (const [kid, dn] of [...knockerDancing.entries()]) {
        if (!isEntityValid(dn.entity)) { knockerDancing.delete(kid); continue; }
        const now = system.currentTick;
        if (now >= dn.endTick) {
            knockerDancing.delete(kid);
            teleportEntitySafe(dn.entity, { x: dn.curX, y: dn.origin.y, z: dn.curZ }, 0);
            try { dn.entity.triggerEvent("wait_end"); } catch {}
            if (isEntityValid(dn.player)) startKnockerWait(dn.player, dn.entity, 120);
            continue;
        }
        if (now >= dn.nextPickTick) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 1.0 + Math.random() * 1.0; // within 2-block radius
            dn.targetX = dn.origin.x + Math.cos(ang) * rad;
            dn.targetZ = dn.origin.z + Math.sin(ang) * rad;
            dn.nextPickTick = now + 14;
        }
        // Move briskly toward target point inside 2-block radius
        dn.curX += (dn.targetX - dn.curX) * 0.16;
        dn.curZ += (dn.targetZ - dn.curZ) * 0.16;
        const elapsed = now - dn.startTick;
        // Rapid bouncy hops (~0.85 blocks high) + spin entity yaw so head turns with body!
        const hopY = dn.origin.y + Math.abs(Math.sin(elapsed * 0.42)) * 0.85;
        dn.yaw = ((dn.yaw ?? 0) + 27) % 360;
        teleportEntitySafe(dn.entity, { x: dn.curX, y: hopY, z: dn.curZ }, dn.yaw);
    }

    // 0. Keep hugging Knockers AND hugging Players strictly locked (1 fixed angle, never drifts!)
    for (const [kid, hf] of [...knockerHugFrozen.entries()]) {
        if (!isEntityValid(hf.entity)) { knockerHugFrozen.delete(kid); continue; }
        teleportEntitySafe(hf.entity, hf.pos, hf.yaw);
        try { hf.entity.setRotation({ x: 0, y: hf.yaw }); } catch {}
    }
    for (const [pid, hp] of [...hugActivePlayers.entries()]) {
        if (!hp.locked) continue;
        if (!isEntityValid(hp.player)) { hugActivePlayers.delete(pid); continue; }
        teleportEntitySafe(hp.player, hp.pos, hp.yaw, hp.pitch ?? 0);
    }
    // 0a. Drive smooth continuous Bézier camera curves every tick (zero 2-point kink, zero head clipping!)
    for (const [pid, cv] of [...hugCameraCurves.entries()]) {
        if (!isEntityValid(cv.player)) { hugCameraCurves.delete(pid); continue; }
        const elapsed = system.currentTick - cv.startTick;
        const t = Math.max(0, Math.min(1, elapsed / cv.durationTicks));
        // Quintic smootherstep (zero velocity & zero acceleration at start and end)
        const s = t * t * t * (t * (t * 6 - 15) + 10);
        const pos = quadBezier(cv.p0, cv.p1, cv.p2, s);
        const look = quadBezier(cv.l0, cv.l1, cv.l2, s);
        try {
            cv.player.runCommand(
                `camera @s set minecraft:free ease 0.08 linear pos ${pos.x.toFixed(3)} ${pos.y.toFixed(3)} ${pos.z.toFixed(3)} facing ${look.x.toFixed(3)} ${look.y.toFixed(3)} ${look.z.toFixed(3)}`
            );
        } catch {}
        if (t >= 1) hugCameraCurves.delete(pid);
    }

    // 0b. Keep waiting Knockers standing in place and looking at the player for 10s (200 ticks)
    if (system.currentTick % 2 === 0) {
        for (const [kid, w] of [...knockerWaiting.entries()]) {
            if (!isEntityValid(w.entity)) { knockerWaiting.delete(kid); continue; }
            if (system.currentTick >= w.untilTick) {
                endKnockerWait(w.entity);
                continue;
            }
            if (isEntityValid(w.player) && w.player.dimension.id === w.entity.dimension.id) {
                const dx = w.player.location.x - w.pos.x;
                const dz = w.player.location.z - w.pos.z;
                const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
                teleportEntitySafe(w.entity, w.pos, yaw);
            } else {
                teleportEntitySafe(w.entity, w.pos, 0);
            }
        }
    }
    // 1. Keep lying Knockers aligned on their bed — if teleported away (>2.5 blocks), auto-wake & reset cleanly!
    for (const [kid, info] of [...knockerLyingBeds.entries()]) {
        const k = info.entity;
        if (!isEntityValid(k)) { knockerLyingBeds.delete(kid); continue; }
        try {
            if (k.dimension.id !== info.dim.id) {
                standUpKnocker(k, true);
                continue;
            }
            const loc = k.location;
            const dBed = Math.hypot(loc.x - info.bed.liePos.x, loc.y - info.bed.liePos.y, loc.z - info.bed.liePos.z);
            if (dBed > 2.5) {
                standUpKnocker(k, true);
                continue;
            }
        } catch {}
        if (system.currentTick % 10 === 0) {
            try {
                const b = info.dim.getBlock(info.bed.foot);
                if (!b || b.typeId !== "minecraft:bed") {
                    standUpKnocker(k, true);
                    continue;
                }
            } catch {}
        }
        teleportEntitySafe(k, info.bed.liePos, info.bed.yaw);
    }

    if (system.currentTick % 2 !== 0) return;

    // 2. Check Knockers running toward their bed waypoint
    for (const [kid, target] of [...knockerRunTargets.entries()]) {
        const k = target.entity;
        if (!isEntityValid(k)) {
            removeMarker(target.marker);
            knockerRunTargets.delete(kid);
            continue;
        }

        const loc = k.location;
        const dx = target.bed.midPos.x - loc.x;
        const dy = target.bed.midPos.y - loc.y;
        const dz = target.bed.midPos.z - loc.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist <= 2.2 || (system.currentTick - target.startedTick) > 200) {
            layKnockerOnBed(k, target.dim, target.bed);
            continue;
        }

        // Help Knocker jump/vault over obstacles (ledges, fences, holes) if stuck for 6+ ticks
        if (target.lastPos) {
            const moved = Math.hypot(loc.x - target.lastPos.x, loc.z - target.lastPos.z);
            if (moved < 0.12) {
                target.stuckTicks = (target.stuckTicks || 0) + 2;
                if (target.stuckTicks >= 6) {
                    target.stuckTicks = 0;
                    const horiz = Math.hypot(dx, dz) || 1;
                    const nx = dx / horiz;
                    const nz = dz / horiz;
                    const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
                    const hopY = dy >= -0.2 ? loc.y + 1.15 : loc.y + 0.5;
                    teleportEntitySafe(k, { x: loc.x + nx * 0.85, y: hopY, z: loc.z + nz * 0.85 }, yaw);
                }
            } else {
                target.stuckTicks = 0;
            }
        }
        target.lastPos = { x: loc.x, y: loc.y, z: loc.z };

        if (target.marker && isEntityValid(target.marker)) {
            try { target.marker.teleport(target.bed.midPos); } catch {}
        }
    }

    // 3. Monitor vanilla player sleep (nighttime)
    for (const player of world.getAllPlayers()) {
        if (daytimeSleepActive.has(player.id)) continue;
        const wasSleeping = playerSleepState.get(player.id) ?? false;
        const isNowSleeping = !!player.isSleeping;
        playerSleepState.set(player.id, isNowSleeping);

        if (!wasSleeping && isNowSleeping) {
            const tier = getTier(getBond(player));
            if (tier >= 2) {
                const match = findLyingKnockerNear(player.dimension.id, player.location, 8);
                if (match && !isSameBed(match.info.bed, player.location)) {
                    const isSoundEvent = Math.random() < 0.25;
                    const playerBed = findNearestBed(player.dimension, player.location, 3);
                    const pPillow = playerBed ? playerBed.pillowPos : { x: player.location.x, y: player.location.y + 0.78, z: player.location.z };
                    const pMid = playerBed ? playerBed.midPos : { x: player.location.x, y: player.location.y + 0.5, z: player.location.z };

                    if (isSoundEvent) {
                        playBedClapsSound(player);
                    } else {
                        // 75% mutual side-lying stare until morning
                        rollKnockerTowardPlayerBed(match.knocker, match.info.bed, pMid);
                        setStareCamera(player, pPillow, match.info.bed.pillowPos);
                    }

                    sleepingWithKnocker.set(player.id, {
                        knocker: match.knocker,
                        dim: player.dimension,
                        playerBedPos: pMid,
                        knockerBedPos: match.info.bed.midPos,
                        mode: isSoundEvent ? "sound" : "stare"
                    });
                }
            }
        } else if (wasSleeping && !isNowSleeping) {
            const sess = sleepingWithKnocker.get(player.id);
            if (sess) {
                sleepingWithKnocker.delete(player.id);
                if (sess.mode === "stare") clearPlayerCamera(player);
                if (isEntityValid(sess.knocker)) standUpKnocker(sess.knocker);
                if (sess.mode === "sound") {
                    try { spawnWhiteBedParticles(sess.dim, sess.playerBedPos, sess.knockerBedPos); } catch {}
                }
            }
        }
    }
}, 1);

// Nightfall check (every 20 ticks): chance for Knocker to lie on a nearby bed at night
system.runInterval(() => {
    try {
        const tod = world.getTimeOfDay();
        const isNight = tod >= 13000 && tod < 23000;
        if (isNight && !lastWasNight) {
            const dim = world.getDimension("overworld");
            const knockers = dim.getEntities({ type: "knocker:obsesion_for_you" });
            for (const k of knockers) {
                if (knockerLyingBeds.has(k.id) || knockerRunTargets.has(k.id)) continue;
                if (Math.random() < 0.5) {
                    const bed = findNearestBed(dim, k.location, 16);
                    if (bed) sendKnockerToBed(k, dim, bed);
                }
            }
        } else if (!isNight && lastWasNight) {
            for (const [kid, info] of [...knockerLyingBeds.entries()]) {
                let busy = false;
                for (const s of sleepingWithKnocker.values()) {
                    if (s.knocker && s.knocker.id === kid) { busy = true; break; }
                }
                if (!busy && isEntityValid(info.entity)) {
                    standUpKnocker(info.entity);
                }
            }
        }
        lastWasNight = isNight;
    } catch {}
}, 20);

// Daytime anytime-sleep when Knocker is lying on a nearby bed and bond is high (tier >= 2)
// Skips daytime to night (13000) when waking up!
try { world.afterEvents.playerInteractWithBlock?.subscribe((event) => {
    const block = event.block;
    const player = event.player;
    if (!block || block.typeId !== "minecraft:bed") return;
    if (daytimeSleepActive.has(player.id) || player.isSleeping) return;

    const tod = world.getTimeOfDay();
    const isDaytime = tod < 12541 || tod >= 23460;
    if (!isDaytime) return;

    const tier = getTier(getBond(player));
    if (tier < 2) return;

    const dim = player.dimension;
    const match = findLyingKnockerNear(dim.id, block.location, 8);
    if (!match) return;
    if (isSameBed(match.info.bed, block.location)) return;

    const playerBed = getBedFootAndYaw(dim, block);
    if (!playerBed) return;

    daytimeSleepActive.add(player.id);
    const isSoundEvent = Math.random() < 0.25;
    const sleepTicks = isSoundEvent ? 175 : 100;
    const knocker = match.knocker;
    const knockerBed = match.info.bed;

    system.run(() => {
        try {
            try { player.runCommand("inputpermission set @s movement disabled"); } catch {}
            try { player.runCommand("inputpermission set @s camera disabled"); } catch {}
            player.teleport(playerBed.liePos, { rotation: { x: 0, y: playerBed.yaw } });
            player.runCommand(`effect @s slowness ${Math.ceil(sleepTicks / 20)} 255 true`);
        } catch {}

        if (isSoundEvent) {
            try { player.runCommand("camera @s fade time 0.4 7.8 0.5 color 0 0 0"); } catch {}
            playBedClapsSound(player);
        } else {
            // 75% mutual side-lying stare until night falls
            rollKnockerTowardPlayerBed(knocker, knockerBed, playerBed.midPos);
            setStareCamera(player, playerBed.pillowPos, knockerBed.pillowPos);
        }

        system.runTimeout(() => {
            daytimeSleepActive.delete(player.id);
            try { player.runCommand("inputpermission set @s movement enabled"); } catch {}
            try { player.runCommand("inputpermission set @s camera enabled"); } catch {}
            clearPlayerCamera(player);
            // Skip daytime -> night falls!
            try { dim.runCommand("time set night"); } catch {}
            try { world.setTimeOfDay(13000); } catch {}
            try {
                player.runCommand("effect @s slowness 0 0 true");
                player.teleport({ x: playerBed.foot.x + 0.5, y: playerBed.foot.y + 0.6, z: playerBed.foot.z + 0.5 });
            } catch {}
            if (isEntityValid(knocker)) standUpKnocker(knocker);
            if (isSoundEvent) {
                spawnWhiteBedParticles(dim, playerBed.midPos, knockerBed.midPos);
            }
        }, sleepTicks);
    });
}); } catch {}


// Wake up Knocker immediately if he gets hit while lying on a bed!
try { world.afterEvents.entityHurt?.subscribe((event) => {
    const hurt = event.hurtEntity;
    if (!hurt || hurt.typeId !== "knocker:obsesion_for_you") return;
    if (knockerLyingBeds.has(hurt.id) || knockerRunTargets.has(hurt.id) || hurt.hasTag("k_lying_bed")) {
        standUpKnocker(hurt, true);
    }
}); } catch {}

// Periodic integrity check (every 30 ticks):
// 1) Guarantee at most 1 Knocker in the entire world (silently remove duplicates)
// 2) Reset any Knocker stuck with k_lying_bed tag that is no longer tracked on a bed
system.runInterval(() => {
    try {
        const allKnockers = [];
        for (const dimId of ["overworld", "nether", "the_end"]) {
            try {
                const list = world.getDimension(dimId).getEntities({ type: "knocker:obsesion_for_you" });
                for (const k of list) allKnockers.push(k);
            } catch {}
        }
        if (allKnockers.length > 1) {
            let keepIdx = allKnockers.findIndex(k =>
                knockerHugFrozen.has(k.id) || knockerLyingBeds.has(k.id) || knockerWaiting.has(k.id) || knockerDancing.has(k.id)
            );
            if (keepIdx < 0) keepIdx = 0;
            for (let i = 0; i < allKnockers.length; i++) {
                if (i !== keepIdx) {
                    try { allKnockers[i].remove(); } catch {}
                }
            }
        }
        for (const k of allKnockers) {
            if (!isEntityValid(k)) continue;
            if (k.hasTag("k_lying_bed") && !knockerLyingBeds.has(k.id)) {
                standUpKnocker(k, true);
            }
        }
    } catch {}
}, 30);


// Prevent scary:whisper from dropping on the ground when a player dies (it is re-given on respawn)
try {
    world.afterEvents.entityDie.subscribe((ev) => {
        const dead = ev.deadEntity;
        if (!dead || dead.typeId !== "minecraft:player") return;
        let dim, loc;
        try {
            dim = dead.dimension;
            loc = { x: dead.location.x, y: dead.location.y, z: dead.location.z };
        } catch { return; }
        const cleanDroppedWhisper = () => {
            try {
                const items = dim.getEntities({ type: "minecraft:item", location: loc, maxDistance: 6 });
                for (const it of items) {
                    try {
                        const comp = it.getComponent("minecraft:item");
                        if (comp && comp.itemStack && comp.itemStack.typeId === "scary:whisper") {
                            it.remove();
                        }
                    } catch {}
                }
            } catch {}
        };
        cleanDroppedWhisper();
        system.runTimeout(cleanDroppedWhisper, 1);
        system.runTimeout(cleanDroppedWhisper, 3);
    });
} catch {}


// After any (re)spawn make sure no vignette overlay stays bound to a stale title string
try {
    world.afterEvents.playerSpawn.subscribe((ev) => {
        const pl = ev.player;
        system.runTimeout(() => { if (isEntityValid(pl)) resetVignetteTitle(pl); }, 10);
    });
} catch {}


// ─────────────────────────────────────────────────────────────────────────────
//  LIBRO DEL KNOCKER (Social): al llegar al vínculo BOOK_BOND, con el Knocker cerca,
//  le da al jugador un libro que escribió para él. Al usarlo se abre la carta.
// ─────────────────────────────────────────────────────────────────────────────
const LEGACY_BOOK_ITEM = "knocker:libro_knocker";   // versión anterior (ítem propio); sigue funcionando
const BOOK_ITEM = "minecraft:book";                  // ahora es un libro normal de Minecraft
const BOOK_NAME = "§6Libro del Knocker";
const BOOK_BOND = 300;
const BOOK_TEXT = "I really like how you never take care of your things, how you are always distracted and never notice me watching you. By the way, thank you for the bread you leave in the chests. It is delicious :D";

// Parte el texto en líneas cortas para mostrarlo también en la descripción del ítem
function wrapLore(text, max) {
    const lines = []; let cur = "";
    for (const w of text.split(" ")) {
        if ((cur + " " + w).trim().length > max) { lines.push(cur); cur = w; }
        else cur = (cur + " " + w).trim();
    }
    if (cur) lines.push(cur);
    return lines.map(l => "§7§o" + l);
}

function makeBook() {
    const item = new ItemStack(BOOK_ITEM, 1);
    try { item.nameTag = BOOK_NAME; } catch {}
    try { item.setLore(wrapLore(BOOK_TEXT, 44)); } catch {}
    return item;
}

function isKnockerBook(item) {
    if (!item) return false;
    if (item.typeId === LEGACY_BOOK_ITEM) return true;
    return item.typeId === BOOK_ITEM && item.nameTag === BOOK_NAME;
}

const BOOK_GIFT_LINES = [
    "I have been thinking about you so much that my hand hurts.",
    "Take the book I wrote for you.",
    "Do not read it in front of me. It embarrasses me."
];
const BOOK_REACT_LINES = [
    "...You read it. Do not say anything.",
    "Did you like it? I wrote three drafts.",
    "If it makes you smile, then the pain in my hand was worth it.",
    "The real bread was delicious. I was not joking."
];

function giveBook(player) {
    if (player.hasTag("k_has_book")) return;
    if (getBond(player) < BOOK_BOND) return;
    const k = nearestKnocker(player, 16);
    if (!k || k.hasTag("escena") || k.hasTag("sentado")) return;

    const item = makeBook();
    let given = false;
    try {
        const inv = player.getComponent("minecraft:inventory");
        if (inv && inv.container && !inv.container.addItem(item)) given = true;
    } catch {}
    if (!given) { try { player.dimension.spawnItem(item, player.location); } catch {} }
    player.addTag("k_has_book");

    const tier = getTier(getBond(player));
    say(player, BOOK_GIFT_LINES[0], tier, 0);
    say(player, BOOK_GIFT_LINES[1], tier, 60);
    say(player, BOOK_GIFT_LINES[2], tier, 120);
}

system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        try { giveBook(player); } catch {}
    }
}, 100);

// Leer el libro al usarlo
world.afterEvents.itemUse.subscribe((event) => {
    if (!isKnockerBook(event.itemStack)) return;
    const player = event.source;
    system.run(() => {
        try {
            const form = new ActionFormData();
            form.title("§6Libro del Knocker");
            form.body(`§7${BOOK_TEXT}`);
            form.button("§8Close");
            form.show(player).then(() => {
                // Primera vez que lo lee: el Knocker reacciona si está cerca
                if (player.hasTag("k_book_read")) return;
                player.addTag("k_book_read");
                if (!nearestKnocker(player, 24)) return;
                say(player, pick(BOOK_REACT_LINES), getTier(getBond(player)), 40);
            });
        } catch {}
    });
});

// ─────────────────────────────────────────────────────────────────────────────
//  ROCA MASCOTA (Jerry): se entrega al alcanzar vínculo 222.
//  El jugador puede renombrarla en el yunque, llevarla en el inventario
//  o colocarla en el suelo. El Knocker habla de ella como buen compañero de charla.
// ─────────────────────────────────────────────────────────────────────────────
const PET_ROCK_ITEM = "scary:pet_rock";
const PET_ROCK_ENTITY = "scary:pet_rock";
const ROCK_BOND = 222;

function givePetRock(player) {
    if (player.hasTag("k_has_petrock")) return;
    if (getBond(player) < ROCK_BOND) return;

    try {
        player.runCommand(`give @s ${PET_ROCK_ITEM} 1`);
        player.addTag("k_has_petrock");
        const tier = getTier(getBond(player));
        say(player, "Take this rock. It is a good conversation partner. You can give it any name you like.", tier, 0);
        say(player, "Carry it with you or leave it on the ground. It will like being near you.", tier, 40);
    } catch {}
}

// Dar la roca cuando se alcance el vínculo
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        try { givePetRock(player); } catch {}
    }
}, 100);

// Colocar la roca en el suelo al usarla (mirando al jugador)
world.afterEvents.itemUse.subscribe((event) => {
    if (event.itemStack?.typeId !== PET_ROCK_ITEM) return;
    const player = event.source;
    system.run(() => {
        try {
            const dir = player.getViewDirection();
            const loc = player.location;
            const place = {
                x: loc.x + dir.x * 1.6,
                y: loc.y,
                z: loc.z + dir.z * 1.6
            };
            const dim = player.dimension;
            const blockY = Math.floor(place.y);
            const ground = dim.getBlock({ x: Math.floor(place.x), y: blockY - 1, z: Math.floor(place.z) });
            if (ground && !ground.isAir) place.y = blockY;

            const rock = dim.spawnEntity(PET_ROCK_ENTITY, place);

            // Hacer que mire hacia el jugador
            const dx = loc.x - place.x;
            const dz = loc.z - place.z;
            const yaw = Math.atan2(-dx, dz) * (180 / Math.PI);
            try {
                rock.teleport(place, { rotation: { x: 0, y: yaw } });
            } catch {}

            const customName = event.itemStack.nameTag;
            if (customName) {
                try { rock.nameTag = customName; } catch {}
            }

            // Quitar el ítem de la mano
            const inv = player.getComponent("minecraft:inventory");
            if (inv && inv.container) {
                let slot = -1;
                try { slot = player.selectedSlotIndex ?? -1; } catch {}
                if (slot < 0) {
                    for (let i = 0; i < inv.container.size; i++) {
                        const it = inv.container.getItem(i);
                        if (it && it.typeId === PET_ROCK_ITEM) { slot = i; break; }
                    }
                }
                if (slot >= 0) {
                    const item = inv.container.getItem(slot);
                    if (item && item.typeId === PET_ROCK_ITEM) {
                        if (item.amount > 1) {
                            item.amount -= 1;
                            inv.container.setItem(slot, item);
                        } else {
                            inv.container.setItem(slot, undefined);
                        }
                    }
                }
            }
        } catch (e) {}
    });
});

// Recoger la roca: clic derecho sobre ella, o golpeándola. Se guarda en el inventario con su nombre.
function pickUpPetRock(player, rock) {
    system.run(() => {
        try {
            if (!isEntityValid(rock) || rock.typeId !== PET_ROCK_ENTITY) return;
            const item = new ItemStack(PET_ROCK_ITEM, 1);
            const name = rock.nameTag;
            if (name) { try { item.nameTag = name; } catch {} }
            let given = false;
            try {
                const inv = player.getComponent("minecraft:inventory");
                if (inv && inv.container) given = !inv.container.addItem(item);   // addItem devuelve lo que no cupo
            } catch {}
            if (!given) { try { player.dimension.spawnItem(item, player.location); } catch {} }
            try { rock.remove(); } catch { try { rock.kill(); } catch {} }
            const tier = getTier(getBond(player));
            if (Math.random() < 0.6) say(player, "The rock returns to you. It is a good conversation partner.", tier, 0);
        } catch {}
    });
}

world.afterEvents.playerInteractWithEntity.subscribe((event) => {
    if (event.target.typeId !== PET_ROCK_ENTITY) return;
    pickUpPetRock(event.player, event.target);
});

// También al golpearla (por si el clic derecho no se registra)
try {
    world.afterEvents.entityHitEntity.subscribe((event) => {
        if (event.hitEntity?.typeId !== PET_ROCK_ENTITY) return;
        if (event.damagingEntity?.typeId !== "minecraft:player") return;
        pickUpPetRock(event.damagingEntity, event.hitEntity);
    });
} catch {}

// Diálogos sobre la roca: el Knocker la comenta con frecuencia (más si está puesta cerca)
const ROCK_TALK_CHANCE = 0.03;      // probabilidad por revisión (cada 10 s). Antes: 0.015
const ROCK_TALK_GAP = 800;          // mínimo ~40 s entre comentarios
const rockNext = new Map();

const ROCK_LINES = [
    "That rock... is a good conversation partner, is it not?",
    "She likes to listen. She does not interrupt. Perfect for you.",
    "You can tell it things. It will not tell anyone.",
    "La dejaste en el suelo. It’s okay. Le gusta el aire.",
    "Your pet rock. It has more patience than I do.",
    "Have you told it about your day yet? I am sure it listens better than anyone.",
    "It never argues with you. It is an excellent conversation partner.",
    "I talk to it too when you are not looking. It is very attentive.",
    "She does not complain, does not move, does not leave. A rock you can trust.",
    "Tell it I said hello. It is a good conversation partner.",
    "It is good that you are not alone. You have someone to talk to now.",
    "Sometimes I think it understands me better than you do. No offense."
];
const ROCK_NAMED_LINES = [
    "{rock} is a good conversation partner.",
    "Have you talked to {rock} today?",
    "{rock} listens to everything. Tell it whatever you want.",
    "I like {rock}. It never interrupts.",
    "I saved a place for {rock}. Right here, near you.",
    "{rock} has more patience than I do, and that is saying something."
];

// Devuelve null si no hay roca puesta cerca, o su nombre ("" si no tiene)
function nearbyRockName(player) {
    try {
        const r = player.dimension.getEntities({ type: PET_ROCK_ENTITY, location: player.location, maxDistance: 24, closest: 1 });
        if (r.length) return r[0].nameTag || "";
    } catch {}
    return null;
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            if (!player.hasTag("k_has_petrock")) continue;
            if (now < (rockNext.get(player.name) ?? 0)) continue;
            const k = nearestKnocker(player, 16);
            if (!k || k.hasTag("escena")) continue;

            const rockName = nearbyRockName(player);
            const chance = rockName === null ? ROCK_TALK_CHANCE : ROCK_TALK_CHANCE * 1.5;
            if (Math.random() > chance) continue;

            const tier = getTier(getBond(player));
            let line;
            if (rockName && Math.random() < 0.6) line = pick(ROCK_NAMED_LINES).replace(/{rock}/g, rockName);
            else line = pick(ROCK_LINES);
            say(player, line, tier, 0);
            rockNext.set(player.name, now + ROCK_TALK_GAP);
        } catch {}
    }
}, 200);


// ─────────────────────────────────────────────────────────────────────────────
//  CHAT (Social): el Knocker responde por el chat a lo que escribes cuando está cerca,
//  igual que The Taber. Con "APIs beta" lee el chat directamente; sin ellas se usa
//  /function knocker/hola  o  /scriptevent knocker:say hola
// ─────────────────────────────────────────────────────────────────────────────
const CHAT_RANGE = 24;            // bloques a los que "te oye"
const CHAT_GAP = 30;              // ticks mínimos entre respuestas al mismo jugador
const CHAT_FALLBACK_CHANCE = 0.5; // probabilidad de contestar algo cuando no entiende
const chatLast = new Map();
let chatMode = "ninguno";

const CHAT_HINTS = [
    ["Talk to me in chat.","Write something. I hear you.","...If you want to tell me something, write it.","You don’t have to touch me. Just write."],
    ["Write something to me in chat.","Talk to me. I am listening.","Tell me something. Por el chat.","Did you want to tell me something? Write it."],
    ["Write to me, {name}. I am listening.","Tell me something in chat. I like reading your messages.","You do not need to touch me. Just talk to me.","Write whatever you want, {name}."],
    ["Write to me, {name}. Every word you say matters to me.","You do not need to touch me to talk. Just type.","Talk to me in chat, my love. I’m listening.","Tell me anything, {name}. I am here."]
];
const CHAT_FALLBACK = [
    ["...","I don’t know what to say.","Why are you talking to me?","I am listening. Sometimes."],
    ["I am listening.","Keep talking.","Mm.","Tell me more."],
    ["I like it when you talk to me, {name}.","Keep going. Don’t stop.","You have my full attention.","And then?"],
    ["Tell me anything you want, {name}. Everything interests me.","Every word you say matters to me. Keep going.","I could listen to you all night.","Talk. I’m listening."]
];
const BREAD_LINES = [
    ["The bread… I don’t know what you’re talking about.","...I haven’t touched it.","Bread? I don’t eat.","That’s none of your business."],
    ["Yes, the bread from the chests. Thank you.","It was good. Don’t tell anyone.","I saw the bread. And I ate it. Sorry. No, no apology.","Leave some again, if you want."],
    ["The bread you leave in the chests is delicious, {name}. Thank you.","Did you know you always leave it in the same chest? I love that.","Thank you for the bread. Truly.","If you leave me more bread, I will write you another letter."],
    ["The bread in your chests is the best thing I eat, {name}. And the best part is knowing you leave it for me.","Thank you for the bread, my love. Every time.","You left bread again. I almost cried.","I keep everything you give me. The bread, no. I eat that. :D"]
];

// Texto normalizado: minúsculas, sin tildes ni signos
function normChat(msg) {
    return String(msg).toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[¿?¡!.,;:()"'*_~-]/g, " ")
        .replace(/\s+/g, " ").trim();
}

// [expresión, acción, ¿funciona aunque no esté cerca?]
// acción: nombre de categoría de diálogo (cadena) o función (jugador) => ...
const CHAT_TRIGGERS = [
    // Órdenes
    [/\b(sientate|sientese|toma asiento|a sentarse)\b/, (p) => handleOrder(p, "sit")],
    [/\b(levantate|ponte de pie|ya puedes levantarte)\b/, (p) => handleOrder(p, "stand")],
    [/\b(deja de seguirme|no me sigas)\b/, (p) => chatFollow(p, false)],
    [/\b(sigueme|puedes seguirme|acompaname)\b/, (p) => chatFollow(p, true)],
    [/\bescenas?\b/, (p) => handleOrder(p, "escenas")],
    [/\b(cama negra|pon una cama|coloca una cama|ponte una cama|pon tu cama|duerme conmigo|duerme a mi lado)\b/, (p) => placeBlackBed(p, false)],
    // Cosas que el addon ya tenía
    [/\b(donde estas de dia|donde te escondes|durante el dia)\b/, "whereDay"],
    [/\b(encuentrame|donde estas|ven por mi)\b/, "findMe", true],
    [/\b(ayuda|auxilio|socorro|salvame)\b/, "help", true],
    [/\b(no te tengo miedo|no me das miedo|no me asustas)\b/, "notScared"],
    [/\b(me das miedo|me asustas|tengo miedo|me asusta)\b/, "youScareMe"],
    [/\b(no soy tuyo|no soy tuya|no eres mio|no te pertenezco)\b/, "notYours"],
    [/\b(deja de mirarme|deja de vigilarme|deja de observarme)\b/, "stopWatching"],
    [/\b(vete|largo|dejame en paz|alejate de mi)\b/, "goAway"],
    [/\b(por favor vete|por favor dejame)\b/, "pleaseLeave"],
    [/\b(me estas siguiendo|por que me sigues)\b/, "areYouFollowing"],
    [/\b(me estas mirando|me estas observando|me vigilas)\b/, "areYouWatching"],
    [/\b(que miras|que me miras|que observas)\b/, "q_watching"],
    [/\b(que quieres|que buscas|que haces aqui)\b/, "q_want"],
    [/\b(quien eres|como te llamas|cual es tu nombre)\b/, "q_who"],
    [/\b(eres real|existes)\b/, "areYouReal"],
    [/\b(no eres real|no existes)\b/, "youreNotReal"],
    [/\b(que eres)\b/, "whatAreYou"],
    [/\b(fuiste humano|eras humano|eres humano)\b/, "wereYouHuman"],
    [/\b(que te hicieron|quien te hizo)\b/, "whatDidTheyDo"],
    [/\b(por que me elegiste|por que yo|por que te elegieron)\b/, "whyMe"],
    [/\b(que paso despues)\b/, "whatHappenedAfter"],
    [/\b(ya hiciste esto|lo has hecho antes|has hecho esto antes)\b/, "doneBefore"],
    [/\b(te atrape|te pille|te vi)\b/, "caughtYou"],
    [/\b(patetico|patetica)\b/, "pathetic"],
    [/\b(dime la verdad|di la verdad|dime algo de verdad)\b/, "tellTrue"],
    [/\b(cuanto tiempo llevas|desde cuando)\b/, "howLong"],
    [/\b(duermes|dormiste|tienes sueno)\b/, "doYouSleep"],
    [/\b(te escucho|te oigo)\b/, "iCanHearYou"],
    [/\b(acercate|ven mas cerca)\b/, "comeCloser"],
    [/\b(he estado pensando en ti|pienso en ti)\b/, "beenThinking"],
    [/\b(lo se|ya lo se|se lo que eres)\b/, "iKnow"],
    // Sentimientos
    [/\b(cuanto me quieres)\b/, "howMuch"],
    [/\b(me quieres|me amas|me quieres mucho)\b/, "doYouLoveMe"],
    [/\b(te amo|te quiero|te adoro)\b/, "iLoveYou"],
    [/\b(te extrano|te echo de menos|te extrane)\b/, "missedYou"],
    [/\b(no te vayas|quedate|no me dejes)\b/, "stayWithMe"],
    [/\b(estoy triste|me siento mal|estoy mal|quiero llorar)\b/, "imSad"],
    [/\b(que piensas de mi|que opinas de mi)\b/, "thinkOfMe"],
    [/\b(tienes miedo|le temes a algo|a que le temes)\b/, "afraidOf"],
    [/\b(que haces cuando no estoy|que haces cuando me voy)\b/, "whenNotHere"],
    [/\b(cuentame un secreto|un secreto|secreto)\b/, "secret"],
    [/\b(te acuerdas|me recuerdas|te acordas)\b/, "doYouRemember"],
    [/\b(amigos|se mi amigo|quieres ser mi amigo)\b/, "beFriends"],
    [/\b(que te gusta|que es lo que te gusta)\b/, "whatDoYouLike"],
    [/\b(algo romantico|algo bonito|algo lindo|dime algo)\b/, "romantic"],
    [/\b(piropo)\b/, "compliment"],
    [/\b(poema|poesia|escribeme un poema)\b/, "poem"],
    [/\b(abrazame|un abrazo|abrazo)\b/, "hug"],
    [/\b(besame|un beso|dame un beso|beso)\b/, "kiss"],
    // Saludos y cortesías
    [/\b(buenas noches|voy a dormir|me voy a dormir)\b/, "goodNight"],
    [/\b(buenos dias|buen dia)\b/, "goodMorning"],
    [/\b(hola|holi|holaa+|buenas|buenas tardes|que onda|que tal|hey)\b/, "q_hello"],
    [/\b(adios|chao|chau|hasta luego|nos vemos|me voy)\b/, "q_bye"],
    [/\b(gracias|muchas gracias)\b/, "q_thanks"],
    [/\b(perdon|lo siento|disculpa|perdoname)\b/, "q_sorry"],
    [/\b(callate|silencio|cierra la boca)\b/, "q_shutup"],
    [/\b(todo bien|estoy bien|bien y tu|que tal estas|como estas)\b/, "q_ok"],
    [/\b(ven|ven aqui|ven aca|acercate)\b/, "q_come"],
    // Cosas del addon: regalo, roca, libro, pan
    [/\b(regalo|regalame|dame algo|tienes algo para mi|me traes algo)\b/, (p) => chatGift(p)],
    [/\b(roca|piedra|mascota)\b/, (p) => chatRock(p)],
    [/\b(libro|carta)\b/, (p) => chatBook(p)],
    [/\bpan\b/, (p) => say(p, pick(BREAD_LINES[getTier(getBond(p))]), getTier(getBond(p)), 0)]
];

function chatFollow(p, wantOn) {
    const off = p.hasTag("k_nofollow");
    if (wantOn === off) handleOrder(p, "follow");       // cambia el estado
    else respond(p, wantOn ? R.followOn : R.followOff, getTier(getBond(p)), 0);
}

function chatRock(p) {
    const tier = getTier(getBond(p));
    const rn = nearbyRockName(p);
    const line = (rn && Math.random() < 0.6) ? pick(ROCK_NAMED_LINES).replace(/{rock}/g, rn) : pick(ROCK_LINES);
    say(p, line, tier, 0);
}

function chatBook(p) {
    const tier = getTier(getBond(p));
    if (p.hasTag("k_has_book")) say(p, pick(BOOK_REACT_LINES), tier, 0);
    else say(p, pick(["A book? I have not written anything yet.","I do not know what book you mean. Not yet.","I am... working on something. Do not ask."]), tier, 0);
}

function dispatchChat(sender, message) {
    try {
        if (!sender || sender.typeId !== "minecraft:player") return;
        const raw = String(message || "").trim();
        if (!raw || raw.startsWith("/") || raw.startsWith("!") || raw.startsWith(".")) return;
        if (activeScene.has(sender.name)) return;

        const now = system.currentTick;
        if (now < (chatLast.get(sender.name) ?? 0)) return;

        const text = normChat(raw);
        if (!text) return;
        const near = !!nearestKnocker(sender, CHAT_RANGE);

        // "sí" / "no" solos
        let action, anywhere = false;
        if (/^(si|claro|aja|por supuesto|vale|ok|esta bien)$/.test(text)) action = "q_yes";
        else if (/^(no|nop|nope|para nada)$/.test(text)) action = "q_no";
        else {
            for (const t of CHAT_TRIGGERS) {
                if (t[0].test(text)) { action = t[1]; anywhere = !!t[2]; break; }
            }
        }

        if (!near && !anywhere) return;                   // solo te oye si está cerca
        chatLast.set(sender.name, now + CHAT_GAP);

        if (typeof action === "string") handleCategory(sender, action);
        else if (typeof action === "function") action(sender);
        else if (Math.random() < CHAT_FALLBACK_CHANCE) {
            const tier = getTier(getBond(sender));
            say(sender, pick(CHAT_FALLBACK[tier]), tier, 20);
        }
    } catch {}
}

// Suscripción al chat (con APIs beta): primero afterEvents y, si no, beforeEvents
try { world.afterEvents.chatSend.subscribe((ev) => dispatchChat(ev.sender, ev.message)); chatMode = "afterEvents"; } catch {}
if (chatMode === "ninguno") {
    try {
        world.beforeEvents.chatSend.subscribe((ev) => { const sd = ev.sender, m = ev.message; system.run(() => dispatchChat(sd, m)); });
        chatMode = "beforeEvents";
    } catch {}
}

// Respaldo sin chat:  /scriptevent knocker:say hola   (también /function knocker/hola)
try {
    const evSignal = (system.afterEvents && system.afterEvents.scriptEventReceive) || (world.afterEvents && world.afterEvents.scriptEventReceive);
    evSignal.subscribe((ev) => {
        const src = ev.sourceEntity;
        if (!src || src.typeId !== "minecraft:player") return;
        if (ev.id === "knocker:say") dispatchChat(src, (ev.message || "hola").toString());
        else if (ev.id === "knocker:diag") {
            try { src.sendMessage(`§8[ diag ] §7Chat del Knocker: ${chatMode}`); } catch {}
        }
    });
} catch {}

// Si el juego no expone el chat, avisa una vez al entrar cómo hablarle
world.afterEvents.playerSpawn.subscribe((event) => {
    if (!event.initialSpawn || chatMode !== "ninguno") return;
    system.runTimeout(() => {
        try { event.player.sendMessage("§8[ The Knocker ]  §7To talk to him in chat, enable \"Beta APIs\" in Experiments, or use §f/function knocker/hola§7."); } catch {}
    }, 100);
});


// ─────────────────────────────────────────────────────────────────────────────
//  ENTRADA AL MUNDO (Social): cuando el Knocker aparece de forma natural,
//  se avisa en el chat como cuando entra un jugador.
// ─────────────────────────────────────────────────────────────────────────────
let spawnAnnounceNext = 0;
try {
    world.afterEvents.entitySpawn.subscribe((event) => {
        try {
            if (!event.entity || event.entity.typeId !== KNOCKER_ID) return;
            if (event.cause === "Loaded" || event.cause === "Born" || event.cause === "Transformed") return;
            if (summoningKnocker) return;                       // lo invocó el jugador (ayuda / encuéntrame)
            if (world.getAbsoluteTime() < FIRST_APPEARANCE_TICKS) return;   // antes del día 2 se elimina en silencio
            const ent = event.entity;
            const now = system.currentTick;
            if (now < spawnAnnounceNext) return;                // no repetir el aviso a cada rato
            spawnAnnounceNext = now + 1200;
            system.run(() => {
                try {
                    if (ent.hasTag("bypass")) return;           // aparición forzada, sin aviso
                    world.sendMessage("§eEl Knocker ha entrado al mundo.");
                } catch {}                                      // si ya no existe, no avisa
            });
        } catch {}
    });
} catch {}

// ─────────────────────────────────────────────────────────────────────────────
//  CAMA NEGRA (Social): con vínculo BED_BOND, el Knocker pone una cama negra
//  pegada a la del jugador (cuando duerme, o si se lo pide por el chat).
// ─────────────────────────────────────────────────────────────────────────────
const BED_BOND = 300;
const BED_SEARCH = 3;                 // radio (bloques) para encontrar la cama del jugador
const BLACK_BED = "minecraft:black_bed";

const BED_LINES = [
    ["No.","That is too much.","...No.","That’s none of your business."],
    ["Not yet. It is too soon for that.","Don’t ask me that yet.","Maybe later.","Not yet."],
    ["I made a bed beside yours, {name}. Black, like me.","There. Now I have somewhere to stay close to you.","I won’t sleep. But I’ll stay close.","A bed beside yours. So I can keep a close eye on you."],
    ["I put a bed beside yours, {name}. Black. So you always know where I am.","I have my place beside you now. You don’t have to say anything.","Sleep peacefully. I’ll be an arm’s length away.","From now on, when you sleep, you won’t sleep alone."]
];
const BED_FAIL_LINES = ["I don’t see your bed around here.","I can’t find a place to put it.","There’s no room beside your bed.","I can’t place it here. Find a bigger space."];

function blockKey(p) { return `${p.x},${p.y},${p.z}`; }

// Cama blanca/colorida cercana: devuelve { foot, head } con bloque y posición
function findBedPair(dim, center) {
    const parts = [];
    const cx = Math.floor(center.x), cy = Math.floor(center.y), cz = Math.floor(center.z);
    for (let dx = -BED_SEARCH; dx <= BED_SEARCH; dx++)
        for (let dy = -1; dy <= 1; dy++)
            for (let dz = -BED_SEARCH; dz <= BED_SEARCH; dz++) {
                try {
                    const pos = { x: cx + dx, y: cy + dy, z: cz + dz };
                    const b = dim.getBlock(pos);
                    if (b && b.typeId.endsWith("_bed") && b.typeId !== BLACK_BED) parts.push({ pos, block: b });
                } catch {}
            }
    for (const a of parts) {
        const aHead = a.block.permutation.getState("head_piece_bit");
        if (aHead !== false) continue;                                   // a = pie de la cama
        for (const b of parts) {
            if (Math.abs(a.pos.x - b.pos.x) + Math.abs(a.pos.z - b.pos.z) !== 1 || a.pos.y !== b.pos.y) continue;
            if (b.block.permutation.getState("head_piece_bit") === true) return { foot: a, head: b };
        }
    }
    return undefined;
}

function isFreeBedSpot(dim, pos) {
    try {
        const b = dim.getBlock(pos);
        const below = dim.getBlock({ x: pos.x, y: pos.y - 1, z: pos.z });
        return !!b && b.isAir && !!below && !below.isAir && !below.isLiquid;
    } catch { return false; }
}

// ¿Ya hay una cama negra pegada?
function hasBlackBedNear(dim, pair) {
    for (const p of [pair.foot.pos, pair.head.pos])
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            try { if (dim.getBlock({ x: p.x + dx, y: p.y, z: p.z + dz }).typeId === BLACK_BED) return true; } catch {}
        }
    return false;
}

// auto = true: lo hace solo mientras duerme (sin quejarse si no puede)
function placeBlackBed(player, auto) {
    try {
        const tier = getTier(getBond(player));
        if (getBond(player) < BED_BOND) {
            if (!auto) say(player, pick(BED_LINES[tier]), tier, 0);
            return false;
        }
        const dim = player.dimension;
        const pair = findBedPair(dim, player.location);
        if (!pair) { if (!auto) say(player, pick(BED_FAIL_LINES), tier, 0); return false; }
        if (hasBlackBedNear(dim, pair)) { if (!auto) say(player, "You already have my bed beside yours.", tier, 0); return false; }

        // Dirección pie -> cabecera; la cama nueva se coloca desplazada de lado
        const vx = pair.head.pos.x - pair.foot.pos.x, vz = pair.head.pos.z - pair.foot.pos.z;
        const sides = [{ x: -vz, z: vx }, { x: vz, z: -vx }];
        for (const s of sides) {
            const footPos = { x: pair.foot.pos.x + s.x, y: pair.foot.pos.y, z: pair.foot.pos.z + s.z };
            const headPos = { x: pair.head.pos.x + s.x, y: pair.head.pos.y, z: pair.head.pos.z + s.z };
            if (!isFreeBedSpot(dim, footPos) || !isFreeBedSpot(dim, headPos)) continue;

            const footState = { ...pair.foot.block.permutation.getAllStates(), occupied_bit: false };
            const headState = { ...pair.head.block.permutation.getAllStates(), occupied_bit: false };
            dim.setBlockPermutation(footPos, BlockPermutation.resolve(BLACK_BED, footState));
            dim.setBlockPermutation(headPos, BlockPermutation.resolve(BLACK_BED, headState));

            if (dim.getBlock(footPos).typeId !== BLACK_BED) { if (!auto) say(player, pick(BED_FAIL_LINES), tier, 0); return false; }
            say(player, pick(BED_LINES[tier]), tier, 30);
            return true;
        }
        if (!auto) say(player, pick(BED_FAIL_LINES), tier, 0);
    } catch {
        if (!auto) { try { say(player, pick(BED_FAIL_LINES), 1, 0); } catch {} }
    }
    return false;
}

// Mientras el jugador duerme y el Knocker está cerca, deja su cama junto a la del jugador
const bedTried = new Map();
system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            if (!player.isSleeping) continue;
            if (getBond(player) < BED_BOND) continue;
            if (now < (bedTried.get(player.name) ?? 0)) continue;
            if (!nearestKnocker(player, 16)) continue;
            bedTried.set(player.name, now + 2400);            // un intento cada ~2 min
            placeBlackBed(player, true);
        } catch {}
    }
}, 40);

// ─────────────────────────────────────────────────────────────────────────────
//  IMITAR EL AGACHARSE (Social): si el jugador se agacha y se levanta varias veces
//  seguidas, el Knocker cercano hace lo mismo.
// ─────────────────────────────────────────────────────────────────────────────
const CROUCH_MIN_BOND = 100;
const CROUCH_TOGGLES = 4;          // cambios de postura dentro de la ventana
const CROUCH_WINDOW = 80;          // ticks (4 s)
const CROUCH_HOLD = 100;           // sigue imitando 5 s después del último cambio
const crouchState = new Map();

function knockerCrouch(k, want) {
    try {
        if (want && !k.hasTag("agachado")) { k.addTag("agachado"); k.triggerEvent("sneak"); }
        else if (!want && k.hasTag("agachado")) { k.removeTag("agachado"); k.triggerEvent("sneaked"); }
    } catch {}
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            let st = crouchState.get(player.name);
            if (!st) { st = { last: false, toggles: [], until: 0, on: false }; crouchState.set(player.name, st); }
            const sneaking = !!player.isSneaking;
            if (sneaking !== st.last) { st.last = sneaking; st.toggles.push(now); }
            st.toggles = st.toggles.filter(t => now - t <= CROUCH_WINDOW);
            if (st.toggles.length >= CROUCH_TOGGLES) st.until = now + CROUCH_HOLD;

            const k = (getBond(player) >= CROUCH_MIN_BOND && now < st.until) ? nearestKnocker(player, 20) : undefined;
            if (k && !k.hasTag("escena") && !k.hasTag("sentado")) {
                st.on = true;
                knockerCrouch(k, sneaking);
            } else if (st.on) {
                st.on = false;                                     // termina la imitación: se levanta
                const any = nearestKnocker(player, 64);
                if (any) knockerCrouch(any, false);
            }
        } catch {}
    }
}, 2);

// ─────────────────────────────────────────────────────────────────────────────
//  REGALOS DEL VÍNCULO MÁXIMO (Social): con 500/500 el Knocker te trae ítems de vez en cuando
//  si está cerca. También puedes pedirle un regalo por el chat ("dame un regalo").
// ─────────────────────────────────────────────────────────────────────────────
const MAX_BOND = 500;
const GIFT_GAP_MIN = 6000;        // ticks entre regalos espontáneos (5 min) ...
const GIFT_GAP_RANDOM = 6000;     // ... más hasta 5 min al azar
const GIFT_ASK_GAP = 3600;        // mínimo 3 min entre regalos pedidos por chat
const giftNext = new Map();

// [ítem, cantidad mínima, cantidad máxima, peso, frase]
const GIFT_POOL = [
    ["minecraft:bread", 1, 3, 20, "Pan. Para devolverte el de los cofres."],
    ["minecraft:cookie", 2, 6, 14, "Cookies. I did not make them. Almost."],
    ["minecraft:apple", 1, 3, 12, "An apple. I found it while thinking of you."],
    ["minecraft:golden_carrot", 1, 3, 8, "Golden carrots. They take better care of you than I do."],
    ["minecraft:poppy", 1, 2, 8, "A flower. Don’t ask where it came from."],
    ["minecraft:cornflower", 1, 2, 6, "This reminded me of you."],
    ["minecraft:honey_bottle", 1, 1, 6, "Honey. To sweeten your day."],
    ["minecraft:cake", 1, 1, 3, "A cake. I felt generous today."],
    ["minecraft:gold_ingot", 1, 3, 7, "Gold. It shines a little less than you do."],
    ["minecraft:emerald", 1, 2, 6, "An emerald. I saved it for you."],
    ["minecraft:diamond", 1, 1, 3, "A diamond. I found it and knew who it belonged to."],
    ["minecraft:book", 1, 1, 3, "A blank book. So you can write something to me."]
];
const GIFT_LINES = [
    "I brought you something. It is not much.",
    "Here. I saved it for you.",
    "For you. Do not thank me.",
    "I left it in your inventory. Don’t ask how.",
    "I thought about you today, so I brought you this.",
    "Un regalo, {name}. Sin motivo. Bueno, con uno."
];

function pickGift() {
    const total = GIFT_POOL.reduce((a, g) => a + g[3], 0);
    let r = Math.random() * total;
    for (const g of GIFT_POOL) { r -= g[3]; if (r <= 0) return g; }
    return GIFT_POOL[0];
}

function giveGift(player) {
    const g = pickGift();
    const amount = g[1] + Math.floor(Math.random() * (g[2] - g[1] + 1));
    const item = new ItemStack(g[0], amount);
    let leftover = false;
    try {
        const inv = player.getComponent("minecraft:inventory");
        if (inv && inv.container) leftover = !!inv.container.addItem(item);
        else leftover = true;
    } catch { leftover = true; }
    if (leftover) { try { player.dimension.spawnItem(item, player.location); } catch {} }
    say(player, pick(GIFT_LINES), 3, 0);
    say(player, g[4], 3, 50);
}

system.runInterval(() => {
    const now = system.currentTick;
    for (const player of world.getAllPlayers()) {
        try {
            if (getBond(player) < MAX_BOND) continue;
            if (activeScene.has(player.name)) continue;
            const nxt = giftNext.get(player.name);
            if (nxt === undefined) { giftNext.set(player.name, now + 1200 + Math.floor(Math.random() * 2400)); continue; }  // primer regalo en 1–3 min
            if (now < nxt) continue;
            const k = nearestKnocker(player, 16);
            if (!k || k.hasTag("escena") || k.hasTag("sentado")) continue;
            giveGift(player);
            giftNext.set(player.name, now + GIFT_GAP_MIN + Math.floor(Math.random() * GIFT_GAP_RANDOM));
        } catch {}
    }
}, 200);

// Pedir un regalo por el chat
function chatGift(p) {
    const tier = getTier(getBond(p));
    if (getBond(p) < MAX_BOND) {
        say(p, pick(["Not yet. When you truly love me, I’ll have something for you.","Gifts are for those who make it to the end. Not yet.","Not yet. But I’m thinking about it."]), tier, 0);
        return;
    }
    const now = system.currentTick;
    if (now < (giftNext.get(p.name + ":ask") ?? 0)) { say(p, pick(["I just gave you something. Wait a little.","My hands are full. Give me a moment.","Later, {name}. I don’t want you getting used to it."]), tier, 0); return; }
    giftNext.set(p.name + ":ask", now + GIFT_ASK_GAP);
    giveGift(p);
}
