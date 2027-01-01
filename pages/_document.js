import Document, { Head, Html, Main, NextScript } from "next/document";

class MyDocument extends Document {
  static async getInitialProps(ctx) {
    const initialProps = await Document.getInitialProps(ctx);
    return { ...initialProps };
  }

  render() {
    return (
      <Html lang="en">
        <Head>
          {/* FontAwesome, loaded OFF the critical path.
              It used to be an `@import` at the top of styles/globals.css, which made
              it a serial dependency inside the blocking stylesheet: the browser had to
              fetch and parse the app CSS first, then request a third-party stylesheet
              (and its font files) from use.fontawesome.com, and only then paint. With
              `media="print"` the stylesheet downloads in parallel, does not block
              rendering, and the tiny onLoad handler flips it to `media="all"` the
              moment it arrives. `<noscript>` keeps the icons for visitors without JS.
              The app only uses 30 classes from this release (see the usage list in the
              icon audit), so the next step - should the CDN ever be a problem - is to
              vendor just those glyphs into public/css. */}
          <link
            rel="preconnect"
            href="https://use.fontawesome.com"
            crossOrigin="anonymous"
          />
          <link
            rel="stylesheet"
            href="https://use.fontawesome.com/releases/v5.7.2/css/all.css"
            media="print"
            onLoad="this.media='all'"
          />
          <noscript>
            <link
              rel="stylesheet"
              href="https://use.fontawesome.com/releases/v5.7.2/css/all.css"
            />
          </noscript>
        </Head>
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}

export default MyDocument;
