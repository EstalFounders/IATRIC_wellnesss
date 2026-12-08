import Demo5FindDoctor from "./Demo5FindDoctor";

/**
 * The white card at the old "Welcome to Healthpath" spot (it replaces the deleted
 * `Demo5About2`).
 *
 * Deliberately NOT `#about-2` / `.abox-2-holder`: those belong to AllAbout2 on
 * /all, which still uses that section, so this card gets its own `#welcome-5`
 * scope (see customStyle.css). It now holds the "Find the right doctor" block -
 * the same job DocGenie's hero search does: the visitor has just read the hero,
 * the next thing to do is search.
 *
 * It overlaps the bottom of the hero photo by **32px less than** `#hero-5`'s own
 * bottom padding (-72 / -56 / -64px on `#welcome-5` in customStyle.css vs
 * padding 104 / 88 / 96px), which leaves a 32px band of photo between the float
 * panel's bottom edge and the card's top edge without the card covering the
 * panel. The old card's -120px is not reused: that went deeper than the padding,
 * which is why the hero used to carry 210px of bottom padding to make room.
 *
 * The card has real content now (so no `aria-hidden`, and the headline inside is
 * an `<h2>` - the homepage `<h1>` lives in the hero strip).
 */
const Demo5WelcomeCard = () => (
  <section
    id="welcome-5"
    className="welcome-section"
    aria-labelledby="find-doctor-title"
  >
    <div className="container">
      <div className="welcome-card">
        <Demo5FindDoctor />
      </div>
    </div>
  </section>
);

export default Demo5WelcomeCard;
