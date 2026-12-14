import { describe, expect, it } from "vitest"
import { calzar, palabrasDe } from "@/lib/atribucion/calce"
import { subtitulosDe } from "@/lib/atribucion/subtitulos"
import { estimarTurnos, partesDeTurnos } from "@/lib/atribucion/turnos"
import { estimarVoces } from "@/lib/ingesta/voces"

/** The 41 claims' citas of the Keynote Panel (DyoA290EGtY) in staging, as Coni pasted them from YouTube's transcript. */
const CITAS = [
  "I would have given anything for him to have a digital option that would have been successful and impactful and helped him because the reality is he just suffered on his own.",
  "The real question is can I support safer, better and more equitable mental health care.",
  "he just listened and in so doing I was able to redefine the meaning of that experience and reclaim the value of that initial experience for myself",
  "the elephant in the room is therapists aren't as good as they need to be either, right? So that's sort of the conundrum. The the real conundrum is quality at the end of the day.",
  "Mental health is expressed through voice, face, movement, behavior, sleep, physiology, environment, and brain activity to just name a few.",
  "AI systems that can help clinicians by simulating for example patients uh instead of just simulating the therapist",
  "I learned from that experience that human relationships, deep in person human connections are essential for mental well-being.",
  "AI based tools, chat bots for example, can sometimes cause people to dissociate, to lose touch with reality if people have deep conversations with them on an ongoing basis for months or years.",
  "AI will replace therapists for those who are never going to seek out a therapist in the first place. There will always be a room for therapists.",
  "they teach them through experiential learning, through hands-on projects, team- based with their peers. And from this, they develop skills to interact with other people successfully and and healthfully.",
  "it's essential also to listen to people's lived experience of mental health conditions",
  "These changes are so cra gradual that are often ignored and sometimes even they are stagmatized stigmatized",
  "the socialization that takes place online is fundamentally thinner and less rewarding than that takes place in person.",
  "it doesn't prioritize engagement with the app itself but rather forming those human relationships outside of use of the app",
  "we cannot have healthc care advances without a modernized regulatory system that engenders trust in these products among providers, among patients and almost more importantly among payers.",
  "when it comes to psychiatry and mental health many of these um tools become uh not that useful because we don't have formal ways of measuring for um annotating safety when it when it's a subjective measure",
  "experts predict 10% of use of US uh adults will use AI for companionship at least once per day by 2027 and uh this is predicted to rise to 30%",
  "Even some uh people consult AI before or sometimes instead of seeing a doctor",
  "the demand for services and the supply of providers. The two lines never meet.",
  "with respect to safety, I think it does require uh bringing in individuals from both AI and and clinical sites, defining the measures",
  "when you co-create products with people from a community that's going to use the product, they're more likely to trust it than if it's created by people in an ivory tower or in a corporation",
  "Listening can be a really powerful healing tool if it is done in the right way.",
  "not that chat bots are bad, right? Because they're there and saying that they're bad and does not use them is not effective.",
  "other types of sensory data, sensory um uh tools like uh variables or even uh ambient contactless sensors can help us understand the uh behavior",
  "the median health care is 13 workers per 100,000 um and in low and middle inome uh countries it's less than two per 100,000",
  "individuals turn to uh general purpose LLMs over purpose fitted options suggests that something about the purpose fitted options whether it's cost or just lack of accessibility or something else means it's not meeting whatever need they need.",
  "we also did a study of university professors asking them if they thought it was their responsibility to help their students understand how to use AI and they universally said no that it was not their job.",
  "he's leveraged those as well to develop a curriculum uh at UC Berkeley",
  "we must not let overregulation slow down the pace unnecessarily because lives are at stake",
  "the challenge with the mental health crisis is so much bigger than AI. Yet AI is taking up almost all the air in the room.",
  "Within six months of doing that training, I was back at work, back enjoying time with friends again. It was a breakthrough.",
  "we can't just expect everybody to go to weekly 45 minute psychotherapy.",
  "have the person define what they want the tool to do if they begin to dissociate. Perhaps contact a friend, contact a family member, contact a clinician",
  "Our early results do show high efficacy in detecting the moments of severity for each symptom automatically, passively and more uh over extended periods of time.",
  "We would not just say here's a new SSRI. Let's test it out in the public before actually having sure that it actually is effective. Right? Yet we've done that with AI.",
  "the resulting chatbot uh chatbot showed measurably improved clinical communication skills and safety consensus uh behavior",
  "A model can sound warm but still fail clinically.",
  "I would make sure that it's co-developed with people with live experience and and guides people toward their peers to to help them uh through that those real relationships.",
  "because of a lived experience-based insight that could not have be seen any other way.",
  "what is our responsibility to ensure that future generations know how to use this technology successfully given that it's not likely going away, right?",
  "It has to be at the front end. It has to be at the start.",
]

describe("the Keynote Panel's committed captions (real data, change 5e)", () => {
  const lineas = subtitulosDe("DyoA290EGtY") ?? []
  const palabras = palabrasDe(partesDeTurnos(lineas, [{ linea: 0, etiqueta: "Hablante 1" }]))

  it("hold every one of the 41 staging citas word for word", () => {
    const calces = CITAS.map((cita) => calzar(cita, palabras))
    expect(CITAS).toHaveLength(41)
    expect(calces.filter((c) => c.puntaje >= 0.8)).toHaveLength(41)
    expect(Math.min(...calces.map((c) => c.puntaje))).toBe(1)
    expect(calces.every((c) => c.clase === "seguro")).toBe(true)
  })

  it("estimate about US$ 0.42 before paying: the turns of 52 minutes plus the voices of up to 8 speakers", () => {
    expect(lineas).toHaveLength(1245)
    expect(estimarTurnos(lineas)).toBe(0.2474)
    expect(estimarVoces(8)).toBe(0.172)
  })
})
